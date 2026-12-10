package com.chief.mobile.call

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * True call-style ringing: a high-importance channel with the bundled ringtone,
 * vibration and a full-screen intent that opens chiefcall://call/<id>.
 */
class AnkitaCallModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AnkitaCall")

    Function("showIncomingCall") { callId: String, caller: String, message: String ->
      val context = appContext.reactContext ?: return@Function "unavailable"
      if (Build.VERSION.SDK_INT >= 33 &&
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
      ) return@Function "permission-required"
      ensureChannel(context)
      val open = Intent(Intent.ACTION_VIEW, Uri.parse("chiefcall://call/$callId")).apply {
        setPackage(context.packageName)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      }
      val pending = PendingIntent.getActivity(
        context, callId.hashCode(), open,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      val notification = NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(context.applicationInfo.icon)
        .setContentTitle(caller.ifBlank { "Ankita" })
        .setContentText(message)
        .setCategory(NotificationCompat.CATEGORY_CALL)
        .setPriority(NotificationCompat.PRIORITY_MAX)
        .setOngoing(true)
        .setAutoCancel(false)
        .setContentIntent(pending)
        .setFullScreenIntent(pending, true)
        .build()
      try {
        NotificationManagerCompat.from(context).notify(callId.hashCode(), notification)
        "shown"
      } catch (_: SecurityException) {
        "permission-required"
      }
    }

    Function("cancelIncomingCall") { callId: String ->
      val context = appContext.reactContext ?: return@Function false
      NotificationManagerCompat.from(context).cancel(callId.hashCode())
      true
    }

    Function("startCallService") { caller: String ->
      val context = appContext.reactContext ?: return@Function false
      val intent = Intent(context, CallForegroundService::class.java)
        .setAction(CallForegroundService.ACTION_START)
        .putExtra(CallForegroundService.EXTRA_CALLER, caller)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent) else context.startService(intent)
      true
    }

    Function("stopCallService") { ->
      val context = appContext.reactContext ?: return@Function false
      context.stopService(Intent(context, CallForegroundService::class.java))
      true
    }
  }

  private fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val audio = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()
    val channel = NotificationChannel(CHANNEL_ID, "Incoming calls", NotificationManager.IMPORTANCE_HIGH).apply {
      description = "Rings when the paired computer calls this phone."
      setSound(Uri.parse("android.resource://" + context.packageName + "/raw/ankita_ringtone"), audio)
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 600, 400, 600)
      lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
      setShowBadge(false)
    }
    context.getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
  }

  companion object {
    private const val CHANNEL_ID = "ankita-calls"
  }
}
