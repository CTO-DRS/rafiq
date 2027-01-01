import 'package:flutter/services.dart';

import 'reminder.dart';

/// نتيجة جدولة إشعار: نجاح، أو سبب صريح لا ادعاء صامت.
class ScheduleResult {
  const ScheduleResult(this.ok, [this.reason = '']);
  final bool ok;
  final String reason;
}

/// إشعارات نظام حقيقية على الهاتف عبر قناة أصلية، بلا مكتبة
/// خارجية. على الويب لا إشعار نظام: يعود سبب صريح ويبقى
/// التذكير محفوظاً ويظهر في الملخص.
abstract interface class NotificationScheduler {
  Future<ScheduleResult> schedule(Reminder reminder);
  Future<void> cancel(int id);
  Future<ScheduleResult> scheduleDailySummary();
  Future<void> cancelDailySummary();
}

class ChannelNotificationScheduler implements NotificationScheduler {
  ChannelNotificationScheduler([MethodChannel? channel])
    : _channel = channel ?? const MethodChannel('rafiq/notifications');
  final MethodChannel _channel;

  static const _unsupported =
      'إشعارات النظام على تطبيق الهاتف فقط، لا على الويب.';

  @override
  Future<ScheduleResult> schedule(Reminder reminder) async {
    try {
      final granted =
          await _channel.invokeMethod<bool>('requestPermission') ?? false;
      if (!granted) {
        return const ScheduleResult(
          false,
          'إذن الإشعارات غير ممنوح، فلم يُجدول تنبيه.',
        );
      }
      await _channel.invokeMethod<void>('schedule', {
        'id': reminder.id,
        'title': 'رفيق يذكّرك',
        'body': reminder.text,
        'atMillis': reminder.due.millisecondsSinceEpoch,
      });
      return const ScheduleResult(true);
    } on MissingPluginException {
      return const ScheduleResult(false, _unsupported);
    } on PlatformException catch (error) {
      return ScheduleResult(false, 'تعذّرت جدولة الإشعار: ${error.message}');
    }
  }

  @override
  Future<void> cancel(int id) async {
    try {
      await _channel.invokeMethod<void>('cancel', {'id': id});
    } on Object {
      // إلغاء على منصة بلا إشعارات: لا شيء مجدول أصلاً.
    }
  }

  @override
  Future<ScheduleResult> scheduleDailySummary() async {
    try {
      final granted =
          await _channel.invokeMethod<bool>('requestPermission') ?? false;
      if (!granted) {
        return const ScheduleResult(false, 'إذن الإشعارات غير ممنوح.');
      }
      await _channel.invokeMethod<void>('scheduleDaily', {
        'hour': 7,
        'minute': 30,
      });
      return const ScheduleResult(true);
    } on MissingPluginException {
      return const ScheduleResult(false, _unsupported);
    } on PlatformException catch (error) {
      return ScheduleResult(false, 'تعذّرت جدولة الملخص: ${error.message}');
    }
  }

  @override
  Future<void> cancelDailySummary() async {
    try {
      await _channel.invokeMethod<void>('cancelDaily');
    } on Object {
      // لا شيء مجدول على هذه المنصة.
    }
  }
}
