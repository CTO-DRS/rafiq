import 'package:flutter/services.dart';

/// حدود الصوت الصريحة، تظهر للمستخدم كما هي.
const voiceLimitsNote =
    'الصوت على الهاتف: التعرف قد يعالج صوتك بخدمة كلام جهازك '
    '(غالباً Google) حسب إعدادات الجهاز، والنطق بصوت الجهاز. '
    'على الويب لا صوت في هذه النسخة. '
    'النص المسموع يملأ خانة الكتابة ولا يُرسل وحده.';

/// صوت إدخال وإخراج عبر قناة أصلية على الهاتف، بلا مكتبة
/// خارجية. غير المتاح يعود null أو false، لا ادعاء سماع.
abstract interface class VoiceService {
  Future<bool> available();
  Future<String?> listen();
  Future<bool> speak(String text);
  Future<void> stopSpeaking();
}

class ChannelVoiceService implements VoiceService {
  ChannelVoiceService([MethodChannel? channel])
    : _channel = channel ?? const MethodChannel('rafiq/voice');
  final MethodChannel _channel;

  @override
  Future<bool> available() async {
    try {
      return await _channel.invokeMethod<bool>('available') ?? false;
    } on Object {
      return false;
    }
  }

  @override
  Future<String?> listen() async {
    try {
      final text = await _channel.invokeMethod<String>('listen');
      final trimmed = text?.trim() ?? '';
      return trimmed.isEmpty ? null : trimmed;
    } on Object {
      return null;
    }
  }

  @override
  Future<bool> speak(String text) async {
    try {
      return await _channel.invokeMethod<bool>('speak', {'text': text}) ??
          false;
    } on Object {
      return false;
    }
  }

  @override
  Future<void> stopSpeaking() async {
    try {
      await _channel.invokeMethod<void>('stopSpeaking');
    } on Object {
      // لا نطق على هذه المنصة.
    }
  }
}
