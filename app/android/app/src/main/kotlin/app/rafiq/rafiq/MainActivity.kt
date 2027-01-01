package app.rafiq.rafiq

import android.Manifest
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.util.Calendar
import java.util.Locale

/// قناتا نظام رفيق: إشعارات تذكير بمنبه غير دقيق عمداً
/// (لا إذن منبه دقيق)، وصوت بتعرف الجهاز ونطقه.
class MainActivity : FlutterActivity() {
    private var speech: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var pendingListen: MethodChannel.Result? = null
    private var pendingPermission: MethodChannel.Result? = null
    private var pendingPermissionCode = 0

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val messenger = flutterEngine.dartExecutor.binaryMessenger
        MethodChannel(messenger, "rafiq/notifications")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "requestPermission" -> requestPermission(
                        Manifest.permission.POST_NOTIFICATIONS, 41, result,
                    )
                    "schedule" -> {
                        scheduleAlarm(
                            id = call.argument<Int>("id") ?: 0,
                            title = call.argument<String>("title") ?: "رفيق",
                            body = call.argument<String>("body") ?: "",
                            atMillis = call.argument<Long>("atMillis") ?: 0L,
                        )
                        result.success(null)
                    }
                    "cancel" -> {
                        cancelAlarm(call.argument<Int>("id") ?: 0)
                        result.success(null)
                    }
                    "scheduleDaily" -> {
                        scheduleDaily(
                            call.argument<Int>("hour") ?: 7,
                            call.argument<Int>("minute") ?: 30,
                        )
                        result.success(null)
                    }
                    "cancelDaily" -> {
                        cancelAlarm(DAILY_ID)
                        result.success(null)
                    }
                    else -> result.notImplemented()
                }
            }
        MethodChannel(messenger, "rafiq/voice")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "available" -> result.success(
                        SpeechRecognizer.isRecognitionAvailable(this),
                    )
                    "listen" -> listen(result)
                    "speak" -> result.success(
                        speak(call.argument<String>("text") ?: ""),
                    )
                    "stopSpeaking" -> {
                        tts?.stop()
                        result.success(null)
                    }
                    else -> result.notImplemented()
                }
            }
    }

    private fun requestPermission(
        permission: String,
        code: Int,
        result: MethodChannel.Result,
    ) {
        if (Build.VERSION.SDK_INT < 33 &&
            permission == Manifest.permission.POST_NOTIFICATIONS
        ) {
            result.success(true)
            return
        }
        if (checkSelfPermission(permission) ==
            PackageManager.PERMISSION_GRANTED
        ) {
            result.success(true)
            return
        }
        pendingPermission = result
        pendingPermissionCode = code
        requestPermissions(arrayOf(permission), code)
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == pendingPermissionCode) {
            pendingPermission?.success(
                grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED,
            )
            pendingPermission = null
        }
    }

    private fun alarmIntent(id: Int, title: String, body: String): PendingIntent {
        val intent = Intent(this, ReminderReceiver::class.java).apply {
            putExtra("id", id)
            putExtra("title", title)
            putExtra("body", body)
        }
        return PendingIntent.getBroadcast(
            this,
            id,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun scheduleAlarm(id: Int, title: String, body: String, atMillis: Long) {
        val alarms = getSystemService(Context.ALARM_SERVICE) as AlarmManager
        // غير دقيق عمداً: لا إذن منبه دقيق، وقد يتأخر دقائق في Doze.
        alarms.setAndAllowWhileIdle(
            AlarmManager.RTC_WAKEUP,
            atMillis,
            alarmIntent(id, title, body),
        )
    }

    private fun scheduleDaily(hour: Int, minute: Int) {
        val next = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            if (timeInMillis <= System.currentTimeMillis()) {
                add(Calendar.DAY_OF_YEAR, 1)
            }
        }
        val alarms = getSystemService(Context.ALARM_SERVICE) as AlarmManager
        alarms.setRepeating(
            AlarmManager.RTC_WAKEUP,
            next.timeInMillis,
            AlarmManager.INTERVAL_DAY,
            alarmIntent(
                DAILY_ID,
                "ملخص يومك من رفيق",
                "افتح رفيق لترى تذكيرات اليوم. المحتوى على جهازك.",
            ),
        )
    }

    private fun cancelAlarm(id: Int) {
        val alarms = getSystemService(Context.ALARM_SERVICE) as AlarmManager
        alarms.cancel(alarmIntent(id, "", ""))
    }

    private fun listen(result: MethodChannel.Result) {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            result.success(null)
            return
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            // إذن أولاً؛ النداء التالي يسمع. لا ادعاء سماع بلا إذن.
            requestPermission(Manifest.permission.RECORD_AUDIO, 42, result)
            return
        }
        pendingListen?.success(null)
        pendingListen = result
        runOnUiThread {
            speech?.destroy()
            val recognizer = SpeechRecognizer.createSpeechRecognizer(this)
            speech = recognizer
            recognizer.setRecognitionListener(object : RecognitionListener {
                override fun onResults(bundle: Bundle?) {
                    val texts = bundle?.getStringArrayList(
                        SpeechRecognizer.RESULTS_RECOGNITION,
                    )
                    finishListen(texts?.firstOrNull())
                }

                override fun onError(error: Int) = finishListen(null)
                override fun onReadyForSpeech(params: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onPartialResults(partial: Bundle?) {}
                override fun onEvent(type: Int, params: Bundle?) {}
            })
            recognizer.startListening(
                Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(
                        RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                        RecognizerIntent.LANGUAGE_MODEL_FREE_FORM,
                    )
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar-SA")
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
                },
            )
        }
    }

    private fun finishListen(text: String?) {
        pendingListen?.success(text)
        pendingListen = null
        speech?.destroy()
        speech = null
    }

    private fun speak(text: String): Boolean {
        if (text.isBlank()) return false
        if (tts == null) {
            tts = TextToSpeech(this) { status ->
                ttsReady = status == TextToSpeech.SUCCESS
                if (ttsReady) {
                    tts?.language = Locale("ar")
                    tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "rafiq")
                }
            }
            return true
        }
        if (!ttsReady) return false
        tts?.language = Locale("ar")
        return tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "rafiq") ==
            TextToSpeech.SUCCESS
    }

    override fun onDestroy() {
        speech?.destroy()
        tts?.shutdown()
        super.onDestroy()
    }

    companion object {
        private const val DAILY_ID = 900001
    }
}
