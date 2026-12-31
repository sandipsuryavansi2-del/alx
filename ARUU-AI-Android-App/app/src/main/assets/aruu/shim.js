/*
 * ARUU AI Android bridge shim.
 * Injected at document-start into the WebView that hosts the bundled web app.
 *
 * It replaces the small set of browser APIs the web build relies on which are
 * missing or restricted inside an Android WebView:
 *   - fetch() for /api/* and cross-origin calls -> native OkHttp bridge
 *   - speechSynthesis / SpeechSynthesisUtterance -> native Android TextToSpeech
 *   - SpeechRecognition / webkitSpeechRecognition -> native Android SpeechRecognizer
 *   - blob/data downloads -> native MediaStore "Downloads/ARUU AI"
 *   - clipboard, external links, window.open
 * It also injects a small Settings button in the web header which opens the
 * native configuration screen (Gemini API key / backend URL / reload).
 */
(function () {
  'use strict';

  // Only run in the top-level document (never inside generated-app preview iframes).
  try {
    if (window.top !== window) return;
  } catch (e) {
    return;
  }
  if (window.__aruuShimInstalled) return;

  var NATIVE = window.AruuNative;
  if (!NATIVE) return;
  window.__aruuShimInstalled = true;

  var origFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  var origOpen = typeof window.open === 'function' ? window.open.bind(window) : null;
  var origAnchorClick = window.HTMLAnchorElement ? window.HTMLAnchorElement.prototype.click : null;

  function safeLog(message) {
    try {
      if (NATIVE.log) NATIVE.log(String(message).slice(0, 1500));
    } catch (e) {
      /* ignore */
    }
  }

  window.addEventListener('error', function (ev) {
    try {
      safeLog('window.error: ' + (ev && ev.message ? ev.message : 'unknown') + ' @ ' + (ev && ev.filename ? ev.filename : '') + ':' + (ev && ev.lineno ? ev.lineno : 0));
    } catch (e) {
      /* ignore */
    }
  });
  window.addEventListener('unhandledrejection', function (ev) {
    try {
      var r = ev && ev.reason;
      safeLog('unhandledrejection: ' + (r && r.message ? r.message : String(r)));
    } catch (e) {
      /* ignore */
    }
  });

  // ---------------------------------------------------------------------------
  // 1. fetch() -> native OkHttp bridge (streaming, abortable, CORS-free)
  // ---------------------------------------------------------------------------
  var pendingRequests = new Map();
  var requestSeq = 0;

  function b64ToBytes(b64) {
    var bin = atob(b64);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function makeAbortError() {
    try {
      return new DOMException('The operation was aborted.', 'AbortError');
    } catch (e) {
      var err = new Error('The operation was aborted.');
      err.name = 'AbortError';
      return err;
    }
  }

  window.__aruuStart = function (id, status, headersJson) {
    var p = pendingRequests.get(id);
    if (!p) return;
    var headers = {};
    try {
      headers = JSON.parse(headersJson || '{}') || {};
    } catch (e) {
      headers = {};
    }
    if (p.aborted) return;
    p.started = true;
    p.status = status;
    p.headers = headers;
    try {
      p.resolveStart({ status: status || 200, headers: headers });
    } catch (e) {
      /* ignore */
    }
  };

  window.__aruuChunk = function (id, b64) {
    var p = pendingRequests.get(id);
    if (!p || p.closed || p.aborted) return;
    var bytes;
    try {
      bytes = b64ToBytes(b64);
    } catch (e) {
      return;
    }
    if (p.controller) {
      try {
        p.controller.enqueue(bytes);
      } catch (e) {
        /* stream already closed */
      }
    } else {
      p.buffer.push(bytes);
    }
  };

  window.__aruuEnd = function (id, errorMessage) {
    var p = pendingRequests.get(id);
    if (!p) return;
    if (!p.started && !p.aborted) {
      // Transport-level failure before any HTTP response was produced.
      p.closed = true;
      pendingRequests.delete(id);
      try {
        p.rejectStart(new TypeError(errorMessage || 'Network request failed'));
      } catch (e) {
        /* ignore */
      }
      return;
    }
    if (p.aborted) {
      p.closed = true;
      pendingRequests.delete(id);
      return;
    }
    if (p.controller) {
      p.closed = true;
      pendingRequests.delete(id);
      try {
        if (errorMessage) p.controller.error(new Error(errorMessage));
        else p.controller.close();
      } catch (e) {
        /* ignore */
      }
    } else {
      p.ended = true;
      p.errorMessage = errorMessage || '';
    }
  };

  if (origFetch) {
    window.fetch = function (input, init) {
      var isRequest = typeof Request !== 'undefined' && input instanceof Request;
      var rawUrl = typeof input === 'string' ? input : input && input.url ? input.url : String(input);
      var u;
      try {
        u = new URL(rawUrl, window.location.href);
      } catch (e) {
        return origFetch(input, init);
      }
      var sameOrigin = u.origin === window.location.origin;
      var isHttp = u.protocol === 'http:' || u.protocol === 'https:';
      var isApi = sameOrigin && (u.pathname === '/api' || u.pathname.indexOf('/api/') === 0);
      var shouldProxy = isApi || (isHttp && !sameOrigin);
      if (!shouldProxy) return origFetch(input, init);

      return (async function () {
        var method = String((init && init.method) || (isRequest ? input.method : 'GET') || 'GET').toUpperCase();
        var bodyText = '';
        try {
          if (init && init.body !== undefined && init.body !== null) {
            if (typeof init.body === 'string') bodyText = init.body;
            else if (typeof URLSearchParams !== 'undefined' && init.body instanceof URLSearchParams) bodyText = init.body.toString();
            else if (typeof Blob !== 'undefined' && init.body instanceof Blob) bodyText = await init.body.text();
            else if (typeof ArrayBuffer !== 'undefined' && init.body instanceof ArrayBuffer) bodyText = new TextDecoder().decode(new Uint8Array(init.body));
            else if (ArrayBuffer.isView(init.body)) bodyText = new TextDecoder().decode(init.body);
            else bodyText = String(init.body);
          } else if (isRequest && method !== 'GET' && method !== 'HEAD') {
            try {
              bodyText = await input.clone().text();
            } catch (e) {
              bodyText = '';
            }
          }
        } catch (e) {
          bodyText = '';
        }

        var rawHeaders = new Headers((init && init.headers) || (isRequest ? input.headers : undefined));
        var headersObj = {};
        rawHeaders.forEach(function (value, key) {
          headersObj[key] = value;
        });

        var signal = (init && init.signal) || (isRequest ? input.signal : null);
        var id = 'r' + (++requestSeq);
        var target = sameOrigin ? u.pathname + u.search : u.href;

        var p = {
          buffer: [],
          controller: null,
          started: false,
          ended: false,
          closed: false,
          aborted: false,
          errorMessage: '',
          resolveStart: null,
          rejectStart: null,
        };
        var startPromise = new Promise(function (resolve, reject) {
          p.resolveStart = resolve;
          p.rejectStart = reject;
        });
        pendingRequests.set(id, p);
        setTimeout(function () {
          if (pendingRequests.get(id) === p) pendingRequests.delete(id);
        }, 600000);

        if (signal) {
          var onAbort = function () {
            if (p.aborted) return;
            p.aborted = true;
            p.closed = true;
            try {
              if (NATIVE.httpAbort) NATIVE.httpAbort(id);
            } catch (e) {
              /* ignore */
            }
            pendingRequests.delete(id);
            if (!p.started) {
              try {
                p.rejectStart(makeAbortError());
              } catch (e) {
                /* ignore */
              }
            }
            if (p.controller) {
              try {
                p.controller.error(makeAbortError());
              } catch (e) {
                /* ignore */
              }
            }
          };
          if (signal.aborted) {
            onAbort();
            throw makeAbortError();
          }
          try {
            signal.addEventListener('abort', onAbort, { once: true });
          } catch (e) {
            /* ignore */
          }
        }

        try {
          NATIVE.httpStart(id, method, target, JSON.stringify(headersObj), bodyText || '');
        } catch (e) {
          pendingRequests.delete(id);
          throw new TypeError('ARUU native bridge unavailable: ' + (e && e.message ? e.message : 'error'));
        }

        var meta = await startPromise;
        if (p.aborted) throw makeAbortError();

        var status = meta.status || 200;
        if (status === 204 || status === 205 || status === 304) {
          pendingRequests.delete(id);
          return new Response(null, { status: status });
        }

        var stream = new ReadableStream({
          start: function (controller) {
            p.controller = controller;
            var queued = p.buffer;
            p.buffer = [];
            for (var i = 0; i < queued.length; i++) {
              try {
                controller.enqueue(queued[i]);
              } catch (e) {
                break;
              }
            }
            if (p.aborted) {
              try {
                controller.error(makeAbortError());
              } catch (e) {
                /* ignore */
              }
              pendingRequests.delete(id);
            } else if (p.ended) {
              p.closed = true;
              pendingRequests.delete(id);
              try {
                if (p.errorMessage) controller.error(new Error(p.errorMessage));
                else controller.close();
              } catch (e) {
                /* ignore */
              }
            }
          },
          cancel: function () {
            p.aborted = true;
            p.closed = true;
            pendingRequests.delete(id);
            try {
              if (NATIVE.httpAbort) NATIVE.httpAbort(id);
            } catch (e) {
              /* ignore */
            }
          },
        });

        var responseHeaders = new Headers();
        if (meta.headers) {
          Object.keys(meta.headers).forEach(function (k) {
            try {
              responseHeaders.set(k, String(meta.headers[k]));
            } catch (e) {
              /* skip forbidden header */
            }
          });
        }
        return new Response(stream, { status: status, headers: responseHeaders });
      })();
    };
  }

  // ---------------------------------------------------------------------------
  // 2. Downloads (blob: / data: anchors created by triggerDownload in the app)
  // ---------------------------------------------------------------------------
  function guessDownloadName() {
    return 'aruu-download-' + Date.now();
  }

  function saveHref(href, name) {
    (async function () {
      try {
        var resp = await origFetch(href);
        var blob = await resp.blob();
        var dataUrl = await new Promise(function (resolve, reject) {
          var reader = new FileReader();
          reader.onloadend = function () {
            resolve(String(reader.result || ''));
          };
          reader.onerror = function () {
            reject(new Error('Unable to read download data'));
          };
          reader.readAsDataURL(blob);
        });
        var idx = dataUrl.indexOf(',');
        var b64 = idx >= 0 ? dataUrl.slice(idx + 1) : '';
        if (!b64) throw new Error('Empty file');
        NATIVE.download(String(name || guessDownloadName()), blob.type || 'application/octet-stream', b64);
      } catch (e) {
        safeLog('download failed: ' + (e && e.message ? e.message : String(e)));
      }
    })();
  }

  function handleAnchorDownload(anchor) {
    if (!anchor) return false;
    var rawHref = anchor.getAttribute('href') || '';
    var download = anchor.getAttribute('download');
    var isBlobOrData = rawHref.indexOf('blob:') === 0 || rawHref.indexOf('data:') === 0;
    if (!isBlobOrData && download === null) return false;

    var absHref = anchor.href || rawHref;
    if (/^https?:/i.test(absHref) && absHref.indexOf(window.location.origin) !== 0) {
      try {
        NATIVE.openExternal(absHref);
      } catch (e) {
        /* ignore */
      }
      return true;
    }
    var name = download && download.trim() ? download.trim() : guessDownloadName();
    saveHref(absHref, name);
    return true;
  }

  if (origAnchorClick) {
    window.HTMLAnchorElement.prototype.click = function () {
      if (handleAnchorDownload(this)) return;
      return origAnchorClick.call(this);
    };
  }
  document.addEventListener(
    'click',
    function (ev) {
      var target = ev.target;
      var anchor = target && target.closest ? target.closest('a') : null;
      if (anchor && handleAnchorDownload(anchor)) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    },
    true
  );

  // ---------------------------------------------------------------------------
  // 3. window.open: external links go to the system browser, blobs stay in WebView
  // ---------------------------------------------------------------------------
  window.open = function (url, target, features) {
    if (url && /^https?:/i.test(String(url))) {
      try {
        NATIVE.openExternal(String(url));
        return null;
      } catch (e) {
        /* fall through */
      }
    }
    return origOpen ? origOpen(url, target, features) : null;
  };

  // ---------------------------------------------------------------------------
  // 4. Clipboard
  // ---------------------------------------------------------------------------
  try {
    var clipboardShim = {
      writeText: function (text) {
        try {
          NATIVE.copyToClipboard(String(text));
        } catch (e) {
          /* ignore */
        }
        return Promise.resolve();
      },
      readText: function () {
        return Promise.resolve('');
      },
    };
    try {
      Object.defineProperty(navigator, 'clipboard', { value: clipboardShim, configurable: true });
    } catch (e) {
      try {
        navigator.clipboard.writeText = clipboardShim.writeText;
      } catch (e2) {
        /* ignore */
      }
    }
  } catch (e) {
    /* ignore */
  }

  // ---------------------------------------------------------------------------
  // 5. speechSynthesis -> native Android TextToSpeech
  // ---------------------------------------------------------------------------
  (function installTtsShim() {
    var state = {
      seq: 0,
      currentId: null,
      utterances: new Map(),
      voices: [
        { name: 'Hindi (India) Default', lang: 'hi-IN', voiceURI: 'hi-IN', default: false, localService: true },
        { name: 'English (India) Default', lang: 'en-IN', voiceURI: 'en-IN', default: true, localService: true },
        { name: 'English (United States) Default', lang: 'en-US', voiceURI: 'en-US', default: false, localService: true },
      ],
    };

    function fire(target, type, event) {
      if (!target) return;
      var handler = target['on' + type];
      if (typeof handler === 'function') {
        try {
          handler.call(target, event);
        } catch (e) {
          safeLog('tts handler error: ' + (e && e.message ? e.message : String(e)));
        }
      }
      var listeners = target._aruuListeners && target._aruuListeners[type];
      if (listeners && listeners.length) {
        listeners.slice().forEach(function (fn) {
          try {
            if (typeof fn === 'function') fn.call(target, event);
            else if (fn && typeof fn.handleEvent === 'function') fn.handleEvent(event);
          } catch (e) {
            /* ignore */
          }
        });
      }
    }

    function AruuUtterance(text) {
      this.text = text == null ? '' : String(text);
      this.lang = 'en-US';
      this.voice = null;
      this.volume = 1;
      this.rate = 1;
      this.pitch = 1;
      this.onstart = null;
      this.onend = null;
      this.onerror = null;
      this.onpause = null;
      this.onresume = null;
      this.onboundary = null;
      this.onmark = null;
      this._aruuListeners = {};
    }
    AruuUtterance.prototype.addEventListener = function (type, fn) {
      if (!this._aruuListeners[type]) this._aruuListeners[type] = [];
      this._aruuListeners[type].push(fn);
    };
    AruuUtterance.prototype.removeEventListener = function (type, fn) {
      var list = this._aruuListeners[type];
      if (!list) return;
      var i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    };

    var synth = {
      speaking: false,
      pending: false,
      paused: false,
      onvoiceschanged: null,
      getVoices: function () {
        return state.voices.slice();
      },
      speak: function (utter) {
        if (!utter) return;
        var id = 'u' + (++state.seq);
        var lang = (utter.voice && utter.voice.lang) || utter.lang || 'en-IN';
        var rate = typeof utter.rate === 'number' && isFinite(utter.rate) ? utter.rate : 1;
        var pitch = typeof utter.pitch === 'number' && isFinite(utter.pitch) ? utter.pitch : 1;
        var volume = typeof utter.volume === 'number' && isFinite(utter.volume) ? utter.volume : 1;
        state.utterances.set(id, utter);
        state.currentId = id;
        synth.speaking = true;
        synth.paused = false;
        try {
          NATIVE.ttsSpeak(id, utter.text == null ? '' : String(utter.text), String(lang), rate, pitch, volume);
        } catch (e) {
          window.__aruuTtsEvent(id, 'error');
        }
      },
      cancel: function () {
        var pending = [];
        state.utterances.forEach(function (u) {
          pending.push(u);
        });
        try {
          NATIVE.ttsStop();
        } catch (e) {
          /* ignore */
        }
        state.utterances.clear();
        state.currentId = null;
        synth.speaking = false;
        synth.paused = false;
        // Notify every queued utterance so awaiting callers never hang.
        pending.forEach(function (utter) {
          try {
            fire(utter, 'end', { type: 'end', utterance: utter, charIndex: 0, elapsedTime: 0 });
          } catch (e) {
            /* ignore */
          }
        });
      },
      pause: function () {
        if (!synth.speaking || synth.paused) return;
        synth.paused = true;
        try {
          NATIVE.ttsPause();
        } catch (e) {
          /* ignore */
        }
      },
      resume: function () {
        if (!synth.paused) return;
        synth.paused = false;
        try {
          NATIVE.ttsResume();
        } catch (e) {
          /* ignore */
        }
      },
      addEventListener: function (type, fn) {
        if (type === 'voiceschanged') {
          var previous = this.onvoiceschanged;
          var self = this;
          this.onvoiceschanged = function (ev) {
            if (typeof previous === 'function') {
              try {
                previous.call(self, ev);
              } catch (e) {
                /* ignore */
              }
            }
            try {
              if (typeof fn === 'function') fn.call(self, ev);
            } catch (e) {
              /* ignore */
            }
          };
        }
      },
      removeEventListener: function () {},
    };

    function nextActiveId() {
      var next = null;
      state.utterances.forEach(function (_u, key) {
        if (next === null) next = key;
      });
      return next;
    }

    window.__aruuTtsEvent = function (id, type) {
      var utter = state.utterances.get(id);
      if (!utter) return;
      var event = { type: type, utterance: utter, charIndex: 0, elapsedTime: 0 };
      if (type === 'start') {
        state.currentId = id;
        synth.speaking = true;
        synth.paused = false;
        fire(utter, 'start', event);
      } else if (type === 'end') {
        state.utterances.delete(id);
        if (state.currentId === id) state.currentId = nextActiveId();
        synth.speaking = state.utterances.size > 0;
        if (!synth.speaking) synth.paused = false;
        fire(utter, 'end', event);
      } else if (type === 'error') {
        state.utterances.delete(id);
        if (state.currentId === id) state.currentId = nextActiveId();
        synth.speaking = state.utterances.size > 0;
        if (!synth.speaking) synth.paused = false;
        fire(utter, 'error', { type: 'error', utterance: utter, error: 'synthesis-failed' });
      }
    };

    try {
      Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true, writable: true });
    } catch (e) {
      try {
        window.speechSynthesis = synth;
      } catch (e2) {
        /* ignore */
      }
    }
    try {
      Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: AruuUtterance, configurable: true, writable: true });
    } catch (e) {
      try {
        window.SpeechSynthesisUtterance = AruuUtterance;
      } catch (e2) {
        /* ignore */
      }
    }
  })();

  // ---------------------------------------------------------------------------
  // 5b. Real TTS audio export (WAV) for downloads / audio history
  // ---------------------------------------------------------------------------
  (function installTtsFileExport() {
    var resolvers = {};
    var buffers = {};

    window.__aruuTtsFileChunk = function (id, chunk) {
      buffers[id] = (buffers[id] || '') + chunk;
    };

    window.__aruuTtsFileDone = function (id, mime, error) {
      var entry = resolvers[id];
      if (!entry) return;
      delete resolvers[id];
      var data = buffers[id] || '';
      delete buffers[id];
      if (error) entry.reject(new Error(error));
      else entry.resolve({ base64: data, mime: mime || 'audio/wav' });
    };

    window.__aruuSaveTtsAudio = function (text, lang, rate, pitch) {
      return new Promise(function (resolve, reject) {
        if (!NATIVE.ttsSynthesizeToFile) {
          reject(new Error('Real TTS export is not available in this build.'));
          return;
        }
        var id = 'ttsfile-' + Date.now() + '-' + Math.floor(Math.random() * 10000);
        resolvers[id] = { resolve: resolve, reject: reject };
        try {
          NATIVE.ttsSynthesizeToFile(
            id,
            String(text || ''),
            String(lang || 'en-IN'),
            Number(rate) || 1,
            Number(pitch) || 1
          );
        } catch (e) {
          delete resolvers[id];
          reject(e);
          return;
        }
        setTimeout(function () {
          if (resolvers[id]) {
            delete resolvers[id];
            delete buffers[id];
            reject(new Error('TTS export timed out.'));
          }
        }, 120000);
      });
    };
  })();

  // ---------------------------------------------------------------------------
  // 6. SpeechRecognition -> native Android SpeechRecognizer
  // ---------------------------------------------------------------------------
  (function installSpeechShim() {
    var active = null;

    window.__aruuSpeechEvent = function (type, payload) {
      var rec = active;
      if (!rec) return;
      if (type === 'start') {
        fire(rec, 'start', { type: 'start' });
      } else if (type === 'result') {
        var alt = [{ transcript: payload || '', confidence: 1 }];
        var results = [alt];
        results.item = function (i) {
          return this[i];
        };
        alt.item = function (i) {
          return this[i];
        };
        var event = { type: 'result', resultIndex: 0, results: results };
        fire(rec, 'result', event);
      } else if (type === 'partial') {
        if (rec.interimResults) {
          var pAlt = [{ transcript: payload || '', confidence: 0.5 }];
          var pResults = [pAlt];
          pResults.item = function (i) {
            return this[i];
          };
          pAlt.item = function (i) {
            return this[i];
          };
          fire(rec, 'result', { type: 'result', resultIndex: 0, results: pResults });
        }
      } else if (type === 'error') {
        fire(rec, 'error', { type: 'error', error: payload || 'no-speech' });
      } else if (type === 'end') {
        active = null;
        fire(rec, 'end', { type: 'end' });
      }
    };

    function fire(rec, type, event) {
      var handler = rec['on' + type];
      if (typeof handler === 'function') {
        try {
          handler.call(rec, event);
        } catch (e) {
          safeLog('speech handler error: ' + (e && e.message ? e.message : String(e)));
        }
      }
      var list = rec._aruuListeners[type];
      if (list && list.length) {
        list.slice().forEach(function (fn) {
          try {
            if (typeof fn === 'function') fn.call(rec, event);
          } catch (e) {
            /* ignore */
          }
        });
      }
    }

    function AruuSpeechRecognition() {
      this.lang = 'en-IN';
      this.continuous = false;
      this.interimResults = false;
      this.maxAlternatives = 1;
      this.onstart = null;
      this.onresult = null;
      this.onerror = null;
      this.onend = null;
      this.onaudiostart = null;
      this.onaudioend = null;
      this.onspeechstart = null;
      this.onspeechend = null;
      this.onnomatch = null;
      this._aruuListeners = {};
    }
    AruuSpeechRecognition.prototype.addEventListener = function (type, fn) {
      if (!this._aruuListeners[type]) this._aruuListeners[type] = [];
      this._aruuListeners[type].push(fn);
    };
    AruuSpeechRecognition.prototype.removeEventListener = function (type, fn) {
      var list = this._aruuListeners[type];
      if (!list) return;
      var i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    };
    AruuSpeechRecognition.prototype.start = function () {
      active = this;
      try {
        NATIVE.startSpeech(String(this.lang || 'en-IN'), !!this.interimResults);
      } catch (e) {
        window.__aruuSpeechEvent('error', 'service-not-allowed');
        window.__aruuSpeechEvent('end', '');
      }
    };
    AruuSpeechRecognition.prototype.stop = function () {
      try {
        NATIVE.stopSpeech();
      } catch (e) {
        /* ignore */
      }
    };
    AruuSpeechRecognition.prototype.abort = function () {
      try {
        NATIVE.abortSpeech();
      } catch (e) {
        /* ignore */
      }
    };

    try {
      Object.defineProperty(window, 'SpeechRecognition', { value: AruuSpeechRecognition, configurable: true, writable: true });
      Object.defineProperty(window, 'webkitSpeechRecognition', { value: AruuSpeechRecognition, configurable: true, writable: true });
    } catch (e) {
      try {
        window.SpeechRecognition = AruuSpeechRecognition;
        window.webkitSpeechRecognition = AruuSpeechRecognition;
      } catch (e2) {
        /* ignore */
      }
    }
  })();

  // ---------------------------------------------------------------------------
  // 7. Inject an "App Settings" gear button in the web header (opens native screen)
  // ---------------------------------------------------------------------------
  var GEAR_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/>' +
    '<circle cx="12" cy="12" r="3"/></svg>';

  function makeGearButton(id) {
    var btn = document.createElement('button');
    btn.id = id;
    btn.type = 'button';
    btn.setAttribute('aria-label', 'ARUU App Settings');
    btn.title = 'App Settings (Gemini API Key / Backend)';
    btn.style.cssText =
      'display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;flex:0 0 auto;' +
      'border-radius:10px;border:1px solid rgba(148,163,184,0.35);background:rgba(236,72,153,0.12);' +
      'color:#ec4899;cursor:pointer;padding:0;margin:0;';
    btn.innerHTML = GEAR_SVG;
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      try {
        NATIVE.openSettings();
      } catch (e) {
        /* ignore */
      }
    });
    return btn;
  }

  function injectSettingsButton() {
    try {
      var header = document.querySelector('header');
      var headerVisible = !!(header && header.offsetParent !== null);
      if (header) {
        var hbtn = document.getElementById('aruu-native-settings-btn');
        if (!hbtn) {
          hbtn = makeGearButton('aruu-native-settings-btn');
          header.appendChild(hbtn);
        }
        try {
          if (getComputedStyle(header).position === 'static') {
            header.style.position = 'relative';
          }
        } catch (e1) {
          /* ignore */
        }
        // Sit just left of the theme toggle so the header stays balanced on small phones.
        hbtn.style.position = 'absolute';
        hbtn.style.right = '54px';
        hbtn.style.top = '50%';
        hbtn.style.transform = 'translateY(-50%)';
        hbtn.style.zIndex = '5';
        hbtn.style.display = headerVisible ? 'inline-flex' : 'none';
      }
      var fab = document.getElementById('aruu-native-settings-fab');
      if (!fab && document.body) {
        fab = makeGearButton('aruu-native-settings-fab');
        fab.style.position = 'fixed';
        fab.style.right = '12px';
        fab.style.bottom = '88px';
        fab.style.zIndex = '2147483000';
        fab.style.display = 'none';
        fab.style.background = 'rgba(15,16,32,0.9)';
        document.body.appendChild(fab);
      }
      if (fab) {
        fab.style.display = headerVisible ? 'none' : 'inline-flex';
      }
    } catch (e) {
      /* ignore */
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectSettingsButton);
  } else {
    injectSettingsButton();
  }
  setTimeout(injectSettingsButton, 400);
  setTimeout(injectSettingsButton, 1500);
  setInterval(injectSettingsButton, 2000);
})();
