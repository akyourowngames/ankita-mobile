package com.chief.mobile.call

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat

/**
 * Keeps the process (and the WebRTC audio session) alive while a call is
 * active, including when the screen is off. Low-importance channel: the ring
 * channel is for the incoming call, this one is a quiet "on a call" reminder.
 */
class CallForegroundService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      stopForeground(STOP_FOREGROUND_REMOVE)
      stopSelf()
      return START_NOT_STICKY
    }
    val caller = intent?.getStringExtra(EXTRA_CALLER)?.take(40) ?: "Ankita"
    ensureChannel()
    val open = Intent(Intent.ACTION_VIEW, Uri.parse("chiefcall://active")).apply {
      setPackage(packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
    val pending = PendingIntent.getActivity(this, ACTIVE_ID, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val notification = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle("On a call")
      .setContentText(caller)
      .setOngoing(true)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setContentIntent(pending)
      .build()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(ACTIVE_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
    } else {
      startForeground(ACTIVE_ID, notification)
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    stopForeground(STOP_FOREGROUND_REMOVE)
    super.onDestroy()
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val channel = NotificationChannel(CHANNEL_ID, "Call in progress", NotificationManager.IMPORTANCE_LOW).apply {
      description = "Shown while a call with this computer is active."
      setShowBadge(false)
      setSound(null, null)
    }
    getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
  }

  companion object {
    const val ACTION_START = "com.chief.mobile.call.START"
    const val ACTION_STOP = "com.chief.mobile.call.STOP"
    const val EXTRA_CALLER = "caller"
    private const val CHANNEL_ID = "ankita-call-active"
    private const val ACTIVE_ID = 42
  }
}
