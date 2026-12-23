package expo.modules.smsbridge

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Telephony
import android.telephony.SmsManager
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private class SmsPermissionException(permission: String) :
  CodedException("ERR_SMS_PERMISSION", "$permission izni verilmemiş.", null)

private class SmsSendException(cause: Throwable) :
  CodedException("ERR_SMS_SEND", "SMS gönderilemedi: ${cause.message}", cause)

class SmsBridgeModule : Module() {
  private var smsReceiver: BroadcastReceiver? = null

  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("SmsBridge")

    Events("onSmsReceived")

    // Varsayılan SMS uygulamasını açmadan, doğrudan SmsManager ile gönderir.
    AsyncFunction("sendSms") { phoneNumber: String, message: String ->
      requirePermission(Manifest.permission.SEND_SMS)

      try {
        val smsManager = getSmsManager()
        val parts = smsManager.divideMessage(message)
        if (parts.size > 1) {
          smsManager.sendMultipartTextMessage(phoneNumber, null, parts, null, null)
        } else {
          smsManager.sendTextMessage(phoneNumber, null, message, null, null)
        }
      } catch (e: Exception) {
        throw SmsSendException(e)
      }
      true
    }

    Function("startListening") {
      requirePermission(Manifest.permission.RECEIVE_SMS)
      if (smsReceiver != null) return@Function true

      val receiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
          if (intent?.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
          val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
          if (messages.isEmpty()) return

          // Uzun (multipart) mesajlar birden çok PDU olarak gelir: gönderene göre birleştir.
          messages
            .groupBy { it.displayOriginatingAddress ?: it.originatingAddress ?: "" }
            .forEach { (sender, parts) ->
              val body = parts.joinToString("") { it.displayMessageBody ?: it.messageBody ?: "" }
              sendEvent("onSmsReceived", mapOf("sender" to sender, "body" to body))
            }
        }
      }

      val filter = IntentFilter(Telephony.Sms.Intents.SMS_RECEIVED_ACTION)
      // SMS_RECEIVED yalnızca sistem tarafından gönderilir; BROADCAST_SMS izni ile
      // başka uygulamaların sahte yayın göndermesi engellenir.
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        context.registerReceiver(
          receiver, filter, Manifest.permission.BROADCAST_SMS, null, Context.RECEIVER_EXPORTED
        )
      } else {
        context.registerReceiver(receiver, filter, Manifest.permission.BROADCAST_SMS, null)
      }
      smsReceiver = receiver
      true
    }

    Function("stopListening") {
      unregister()
      true
    }

    OnDestroy {
      unregister()
    }
  }

  private fun unregister() {
    val receiver = smsReceiver ?: return
    smsReceiver = null
    try {
      appContext.reactContext?.applicationContext?.unregisterReceiver(receiver)
    } catch (_: IllegalArgumentException) {
      // Zaten kaydı silinmiş.
    }
  }

  private fun requirePermission(permission: String) {
    if (context.checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) {
      throw SmsPermissionException(permission)
    }
  }

  @Suppress("DEPRECATION")
  private fun getSmsManager(): SmsManager =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      context.getSystemService(SmsManager::class.java)
    } else {
      SmsManager.getDefault()
    }
}
