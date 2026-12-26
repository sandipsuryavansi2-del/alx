package com.aruu.ai.app.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val BgColor = Color(0xFF07070D)
private val CardColor = Color(0xFF0F1020)
private val BorderColor = Color(0xFF2A2A44)
private val PinkColor = Color(0xFFEC4899)
private val LinkColor = Color(0xFF60A5FA)
private val MutedColor = Color(0xFF94A3B8)
private val LightText = Color(0xFFE2E8F0)

@Composable
fun SetupScreen(
    initialKey: String,
    initialBackend: String,
    firstRun: Boolean,
    onSave: (String, String) -> Unit,
    onSkip: () -> Unit
) {
    var apiKey by remember { mutableStateOf(initialKey) }
    var backend by remember { mutableStateOf(initialBackend) }
    var showKey by remember { mutableStateOf(false) }
    val context = LocalContext.current
    val canSave = !firstRun || apiKey.isNotBlank() || backend.isNotBlank()

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(BgColor)
            .imePadding(),
        contentAlignment = Alignment.TopCenter
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .widthIn(max = 540.dp)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 22.dp, vertical = 20.dp)
        ) {
            Text(
                text = "ARUU AI",
                color = PinkColor,
                fontSize = 32.sp,
                fontWeight = FontWeight.Black
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = if (firstRun) "Welcome! Connect your AI engine to get started."
                else "App Settings",
                color = LightText,
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold
            )
            Spacer(Modifier.height(18.dp))

            Surface(
                shape = RoundedCornerShape(20.dp),
                color = CardColor,
                border = BorderStroke(1.dp, BorderColor),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(18.dp)) {
                    Text(
                        text = "Gemini API Key",
                        color = Color.White,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = apiKey,
                        onValueChange = { apiKey = it },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        placeholder = { Text("AIza...", color = MutedColor) },
                        visualTransformation = if (showKey) VisualTransformation.None
                        else PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                        shape = RoundedCornerShape(12.dp),
                        trailingIcon = {
                            Text(
                                text = if (showKey) "Hide" else "Show",
                                color = PinkColor,
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 13.sp,
                                modifier = Modifier
                                    .clickable { showKey = !showKey }
                                    .padding(8.dp)
                            )
                        }
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Get a free key from Google AI Studio",
                            color = LinkColor,
                            fontSize = 13.sp,
                            textDecoration = TextDecoration.Underline,
                            modifier = Modifier.clickable {
                                openBrowser(context, "https://aistudio.google.com/app/apikey")
                            }
                        )
                    }
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text = "Your key is stored only on this device in encrypted storage and is used for Chat, Voice Assistant, Voice Studio, PDF/Image AI, Link Analyzer, Auto Developer and Gemini model tests.",
                        color = MutedColor,
                        fontSize = 12.sp,
                        lineHeight = 17.sp
                    )

                    Spacer(Modifier.height(20.dp))
                    Text(
                        text = "Custom Backend URL (optional)",
                        color = Color.White,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = backend,
                        onValueChange = { backend = it },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        placeholder = { Text("https://your-server.example.com", color = MutedColor) },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                        shape = RoundedCornerShape(12.dp)
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text = "Leave empty to use the built-in native AI engine with your Gemini key. If set, every /api request of the app is forwarded to that server instead (for example your own deployed ARUU AI Node backend).",
                        color = MutedColor,
                        fontSize = 12.sp,
                        lineHeight = 17.sp
                    )
                }
            }

            Spacer(Modifier.height(20.dp))
            Button(
                onClick = { onSave(apiKey.trim(), backend.trim()) },
                enabled = canSave,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp),
                shape = RoundedCornerShape(14.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = PinkColor,
                    contentColor = Color.White
                )
            ) {
                Text(
                    text = if (firstRun) "Save & Start" else "Save Settings",
                    fontWeight = FontWeight.Bold,
                    fontSize = 15.sp
                )
            }

            if (firstRun) {
                Spacer(Modifier.height(6.dp))
                TextButton(
                    onClick = onSkip,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Skip for now", color = MutedColor)
                }
                Text(
                    text = "You can add your key later using the gear (⚙) button in the ARUU AI header. The app still opens without a key, but AI features will ask you to add one.",
                    color = MutedColor,
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                    modifier = Modifier.fillMaxWidth()
                )
            }
            if (!canSave) {
                Spacer(Modifier.height(8.dp))
                Text(
                    text = "Enter a Gemini API key (or a backend URL) to continue, or tap Skip for now.",
                    color = Color(0xFFFBBF24),
                    fontSize = 12.sp
                )
            }
            Spacer(Modifier.height(16.dp))
        }
    }
}

private fun openBrowser(context: Context, url: String) {
    try {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    } catch (_: Exception) {
    }
}
