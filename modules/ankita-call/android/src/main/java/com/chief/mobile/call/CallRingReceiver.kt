package com.chief.mobile.call

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Re-rings one urgent call after two minutes, even while the app sleeps. */
class CallRingReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != ACTION_REPEAT) return
    val callId = intent.getStringExtra(EXTRA_CALL_ID) ?: return
    val caller = intent.getStringExtra(EXTRA_CALLER) ?: "Ankita"
    val message = intent.getStringExtra(EXTRA_MESSAGE) ?: ""
    val attempts = intent.getIntExtra(EXTRA_ATTEMPTS, MAX_RING_ATTEMPTS)
    if (attempts > MAX_RING_ATTEMPTS) return
    CallRingNotifier.show(context, callId, caller, message, urgent = true, silent = false, attempts = attempts)
  }
}
