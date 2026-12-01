package com.example.nsyu

import android.content.ActivityNotFoundException
import android.content.Intent
import androidx.core.content.FileProvider
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "nsyu/whatsapp").setMethodCallHandler { call, result ->
            if (call.method != "sendImage") {
                result.notImplemented()
                return@setMethodCallHandler
            }
            val path = call.argument<String>("path") ?: return@setMethodCallHandler result.success(false)
            val text = call.argument<String>("text") ?: ""
            val phone = call.argument<String>("phone") ?: ""
            result.success(sendImage(File(path), text, phone))
        }
    }

    /**
     * Opens WhatsApp (or WhatsApp Business) with the image and caption. When a phone
     * number is given, WhatsApp opens that customer's chat directly. Returns false
     * when neither app is installed, so the app can show the normal share sheet.
     */
    private fun sendImage(file: File, text: String, phone: String): Boolean {
        val uri = FileProvider.getUriForFile(this, "$packageName.share_files", file)
        for (pkg in listOf("com.whatsapp", "com.whatsapp.w4b")) {
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "image/png"
                setPackage(pkg)
                putExtra(Intent.EXTRA_STREAM, uri)
                if (text.isNotEmpty()) putExtra(Intent.EXTRA_TEXT, text)
                if (phone.isNotEmpty()) putExtra("jid", "$phone@s.whatsapp.net")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            try {
                startActivity(intent)
                return true
            } catch (_: ActivityNotFoundException) {
                // try the next WhatsApp app
            }
        }
        return false
    }
}
