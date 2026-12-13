package com.chief.mobile.call

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

private const val CHANNEL_NORMAL = "ankita-calls"
private const val CHANNEL_URGENT = "ankita-calls-urgent"
internal const val ACTION_REPEAT = "com.chief.mobile.call.REPEAT"
internal const val EXTRA_CALL_ID = "callId"
internal const val EXTRA_CALLER = "caller"
internal const val EXTRA_MESSAGE = "message"
internal const val EXTRA_ATTEMPTS = "attempts"
internal const val MAX_RING_ATTEMPTS = 2 // One repeat after the first ring, never a loop.
private const val URGENT_REPEAT_MS = 120_000L
private const val PREFS = "ankita-call"
private const val PREF_DND_GRANTED = "dndGranted"
private val VIBRATION_PATTERN = longArrayOf(0, 600, 400, 600)

/**
 * True call-style ringing: a high-importance channel with the bundled ringtone,
 * vibration and a full-screen intent that opens chiefcall://call/<id>. Urgent
 * rings use the alarm stream and repeat once; everything degrades to a heads-up
 * when the OS withholds full-screen or Do-Not-Disturb access.
 */
class AnkitaCallModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AnkitaCall")

    Function("showIncomingCall") { callId: String, caller: String, message: String, options: String? ->
      val context = appContext.reactContext ?: return@Function "unavailable"
      if (Build.VERSION.SDK_INT >= 33 &&
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
      ) return@Function "permission-required"
      val parsed = runCatching { JSONObject(options ?: "{}") }.getOrElse { JSONObject() }
      val urgent = parsed.optString("urgency") == "urgent"
      val silent = parsed.optBoolean("silent", false)
      val shown = CallRingNotifier.show(context, callId, caller, message, urgent, silent, 0)
      if (shown) "shown" else "permission-required"
    }

    Function("cancelIncomingCall") { callId: String ->
      val context = appContext.reactContext ?: return@Function false
      CallRingNotifier.cancel(context, callId)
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

    Function("canBypassDnd") { ->
      val context = appContext.reactContext ?: return@Function false
      context.getSystemService(NotificationManager::class.java)?.isNotificationPolicyAccessGranted == true
    }

    Function("openDndAccessSettings") { ->
      val context = appContext.reactContext ?: return@Function false
      runCatching {
        context.startActivity(Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
      true
    }

    Function("canUseFullScreenIntentNow") { ->
      val context = appContext.reactContext ?: return@Function false
      if (Build.VERSION.SDK_INT < 34) true
      else context.getSystemService(NotificationManager::class.java)?.canUseFullScreenIntent() == true
    }

    Function("openFullScreenIntentSettings") { ->
      val context = appContext.reactContext ?: return@Function false
      if (Build.VERSION.SDK_INT >= 34) {
        runCatching {
          context.startActivity(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
            Uri.parse("package:" + context.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
      }
      true
    }
  }
}

/** Builds, posts and repeats the incoming-call notification outside any window. */
object CallRingNotifier {
  fun show(context: Context, callId: String, caller: String, message: String, urgent: Boolean, silent: Boolean, attempts: Int): Boolean {
    ensureChannels(context, urgent)
    val open = Intent(Intent.ACTION_VIEW, Uri.parse("chiefcall://call/$callId")).apply {
      setPackage(context.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
    val content = PendingIntent.getActivity(context, callId.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val answer = PendingIntent.getActivity(context, callId.hashCode() + 1,
      Intent(open).setData(Uri.parse("chiefcall://call/$callId?a=answer")), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val decline = PendingIntent.getActivity(context, callId.hashCode() + 2,
      Intent(open).setData(Uri.parse("chiefcall://call/$callId?a=decline")), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val person = Person.Builder().setName(caller.ifBlank { "Ankita" }).setImportant(true).build()
    val builder = NotificationCompat.Builder(context, if (urgent) CHANNEL_URGENT else CHANNEL_NORMAL)
      .setSmallIcon(context.applicationInfo.icon)
      .setContentTitle(caller.ifBlank { "Ankita" })
      .setContentText(message)
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setOngoing(true)
      .setAutoCancel(false)
      .setWhen(System.currentTimeMillis())
      .setShowWhen(true)
      .setSilent(silent)
      .setContentIntent(content)
      .addPerson(person)
    if (Build.VERSION.SDK_INT >= 31) {
      builder.setStyle(NotificationCompat.CallStyle.forIncomingCall(person, decline, answer))
    }
    val fullScreenAllowed = Build.VERSION.SDK_INT < 34 ||
      context.getSystemService(NotificationManager::class.java)?.canUseFullScreenIntent() != false
    if (fullScreenAllowed) builder.setFullScreenIntent(content, true)
    return try {
      NotificationManagerCompat.from(context).notify(callId.hashCode(), builder.build())
      if (urgent && !silent && attempts < MAX_RING_ATTEMPTS) scheduleRepeat(context, callId, caller, message, attempts + 1)
      true
    } catch (_: SecurityException) {
      false
    }
  }

  fun cancel(context: Context, callId: String) {
    repeatIntent(context, callId, "", "", 0, PendingIntent.FLAG_NO_CREATE)?.let { alarm(context)?.cancel(it) }
    NotificationManagerCompat.from(context).cancel(callId.hashCode())
  }

  private fun alarm(context: Context): AlarmManager? = context.getSystemService(AlarmManager::class.java)

  private fun repeatIntent(context: Context, callId: String, caller: String, message: String, attempts: Int, flags: Int): PendingIntent? {
    val intent = Intent(context, CallRingReceiver::class.java)
      .setAction(ACTION_REPEAT)
      .putExtra(EXTRA_CALL_ID, callId)
      .putExtra(EXTRA_CALLER, caller)
      .putExtra(EXTRA_MESSAGE, message)
      .putExtra(EXTRA_ATTEMPTS, attempts)
    return PendingIntent.getBroadcast(context, callId.hashCode() + 3, intent, flags or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun scheduleRepeat(context: Context, callId: String, caller: String, message: String, attempts: Int) {
    val manager = alarm(context) ?: return
    val pending = repeatIntent(context, callId, caller, message, attempts, PendingIntent.FLAG_UPDATE_CURRENT) ?: return
    val at = System.currentTimeMillis() + URGENT_REPEAT_MS
    if (Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms()) {
      manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
    } else {
      manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
    }
  }

  private fun ensureChannels(context: Context, urgent: Boolean) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    if (manager.getNotificationChannel(CHANNEL_NORMAL) == null) {
      val ringtone = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()
      val channel = NotificationChannel(CHANNEL_NORMAL, "Incoming calls", NotificationManager.IMPORTANCE_HIGH).apply {
        description = "Rings when the paired computer calls this phone."
        setSound(Uri.parse("android.resource://" + context.packageName + "/raw/ankita_ringtone"), ringtone)
        enableVibration(true)
        vibrationPattern = VIBRATION_PATTERN
        lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
        setShowBadge(false)
      }
      manager.createNotificationChannel(channel)
    }
    if (!urgent && manager.getNotificationChannel(CHANNEL_URGENT) == null) return
    val canBypass = manager.isNotificationPolicyAccessGranted
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val existing = manager.getNotificationChannel(CHANNEL_URGENT)
    val grantedBefore = prefs.getInt(PREF_DND_GRANTED, 0) == 1
    if (existing != null && (!canBypass || grantedBefore)) return
    if (existing != null) manager.deleteNotificationChannel(CHANNEL_URGENT)
    val alarmAudio = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_ALARM)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()
    val channel = NotificationChannel(CHANNEL_URGENT, "Urgent calls", NotificationManager.IMPORTANCE_HIGH).apply {
      description = "Rings through like an alarm for reasons you marked urgent."
      setSound(Uri.parse("android.resource://" + context.packageName + "/raw/ankita_ringtone"), alarmAudio)
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 900, 500, 900, 500, 900)
      lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
      setShowBadge(false)
      if (canBypass) setBypassDnd(true)
    }
    manager.createNotificationChannel(channel)
    prefs.edit().putInt(PREF_DND_GRANTED, if (canBypass) 1 else 0).apply()
  }
}
