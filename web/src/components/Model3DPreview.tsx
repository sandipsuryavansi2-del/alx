import React, { useEffect, useRef } from 'react';
import { Download, RotateCcw, Sparkles } from 'lucide-react';
import {
  hexToRgb,
  makeGeometry,
  multiply,
  perspective,
  rotation,
  type ModelSpec,
} from '../utils/model3d';

const VS = `
attribute vec3 aPos;
attribute vec3 aNormal;
uniform mat4 uProj;
uniform mat4 uView;
uniform mat4 uModel;
varying vec3 vNormal;
void main() {
  vNormal = mat3(uModel) * aNormal;
  gl_Position = uProj * uView * uModel * vec4(aPos, 1.0);
}`;

const FS = `
precision mediump float;
uniform vec3 uColor;
uniform vec3 uAccent;
varying vec3 vNormal;
void main() {
  vec3 n = normalize(vNormal);
  float light = max(dot(n, normalize(vec3(0.5, 0.8, 0.9))), 0.0);
  float rim = pow(1.0 - abs(n.z), 2.0);
  vec3 col = mix(uColor, uAccent, rim * 0.55) * (0.35 + 0.75 * light);
  gl_FragColor = vec4(col, 1.0);
}`;

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

export const Model3DPreview: React.FC<{ spec: ModelSpec }> = ({ spec }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ x: number; y: number; rx: number; ry: number } | null>(null);
  const anglesRef = useRef({ rx: -0.25, ry: 0.6 });
  const specRef = useRef(spec);
  specRef.current = spec;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl =
      (canvas.getContext('webgl') as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) return;

    const vs = compile(gl, gl.VERTEX_SHADER, VS);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return;
    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);

    const aPos = gl.getAttribLocation(program, 'aPos');
    const aNormal = gl.getAttribLocation(program, 'aNormal');
    const uProj = gl.getUniformLocation(program, 'uProj');
    const uView = gl.getUniformLocation(program, 'uView');
    const uModel = gl.getUniformLocation(program, 'uModel');
    const uColor = gl.getUniformLocation(program, 'uColor');
    const uAccent = gl.getUniformLocation(program, 'uAccent');

    const geometry = makeGeometry(specRef.current.shape);
    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geometry.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);

    const normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geometry.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(aNormal);
    gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 0, 0);

    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geometry.indices, gl.STATIC_DRAW);

    gl.enable(gl.DEPTH_TEST);
    let raf = 0;
    let last = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = canvas.clientWidth || 260;
      if (canvas.width !== Math.round(size * dpr)) {
        canvas.width = Math.round(size * dpr);
        canvas.height = Math.round(size * dpr);
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      if (specRef.current.spin && !dragRef.current) {
        anglesRef.current.ry += dt * 0.0007;
      }
      const { rx, ry } = anglesRef.current;
      const view = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -4.2, 1];
      gl.uniformMatrix4fv(
        uProj,
        false,
        new Float32Array(perspective(Math.PI / 4, 1, 0.1, 100))
      );
      gl.uniformMatrix4fv(uView, false, new Float32Array(view));
      gl.uniformMatrix4fv(uModel, false, new Float32Array(rotation(rx, ry)));
      const [cr, cg, cb] = hexToRgb(specRef.current.color);
      const [ar, ag, ab] = hexToRgb(specRef.current.accent);
      gl.uniform3f(uColor, cr, cg, cb);
      gl.uniform3f(uAccent, ar, ag, ab);
      gl.drawElements(gl.TRIANGLES, geometry.indices.length, gl.UNSIGNED_SHORT, 0);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      gl.deleteBuffer(posBuf);
      gl.deleteBuffer(normBuf);
      gl.deleteBuffer(idxBuf);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  const downloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `aruu-${spec.shape}-model.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div className="p-3 rounded-2xl border border-fuchsia-500/30 bg-gradient-to-br from-fuchsia-500/10 to-cyan-500/5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-fuchsia-600 dark:text-fuchsia-300">
          <Sparkles className="w-4 h-4" /> 3D Model: {spec.label}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              anglesRef.current = { rx: -0.25, ry: 0.6 };
            }}
            className="p-1 rounded-lg border border-slate-200 dark:border-white/10"
            aria-label="Reset view"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={downloadPng}
            className="p-1 rounded-lg border border-slate-200 dark:border-white/10"
            aria-label="Download PNG"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        className="w-full h-56 rounded-xl bg-slate-950/60 cursor-grab active:cursor-grabbing touch-none"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = {
            x: e.clientX,
            y: e.clientY,
            rx: anglesRef.current.rx,
            ry: anglesRef.current.ry,
          };
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d) return;
          anglesRef.current = {
            rx: d.rx + (e.clientY - d.y) * 0.01,
            ry: d.ry + (e.clientX - d.x) * 0.01,
          };
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
      />
      <div className="text-[11px] text-slate-500">
        {spec.description || `${spec.shape} · drag karke ghumao · live WebGL`}
      </div>
    </div>
  );
};
