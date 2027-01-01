import 'package:material_ui/material_ui.dart';

import '../reminders/reminder.dart';
import '../theme.dart';
import '../voice/voice_service.dart';

/// قسم التذكيرات والملخص اليومي وحدود الصوت في القائمة
/// الجانبية. لا شريط سفلي؛ كل شيء هنا أو في المحادثة.
class RemindersTile extends StatelessWidget {
  const RemindersTile({
    super.key,
    required this.reminders,
    required this.dailySummaryOn,
    required this.onDailySummary,
    required this.onDelete,
    required this.onShowSummary,
  });

  final List<Reminder> reminders;
  final bool dailySummaryOn;
  final ValueChanged<bool> onDailySummary;
  final ValueChanged<Reminder> onDelete;
  final VoidCallback onShowSummary;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const ListTile(
          leading: Icon(Icons.notifications_outlined),
          title: Text('التذكيرات'),
          subtitle: Text('مشفرة على الجهاز، إشعار نظام على الهاتف'),
        ),
        if (reminders.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(horizontal: 16),
            child: Text(
              'لا تذكيرات. اكتب «ذكرني بعد ساعة بالدواء».',
              style: TextStyle(color: RafiqTheme.muted),
            ),
          )
        else
          for (final reminder in reminders)
            ListTile(
              dense: true,
              title: Text(reminder.text),
              subtitle: Text(
                '${reminder.due.year}/${reminder.due.month}/${reminder.due.day} '
                '${reminder.due.hour.toString().padLeft(2, '0')}:'
                '${reminder.due.minute.toString().padLeft(2, '0')}',
              ),
              trailing: IconButton(
                tooltip: 'إلغاء التذكير',
                icon: const Icon(Icons.delete_outline),
                onPressed: () => onDelete(reminder),
              ),
            ),
        SwitchListTile(
          title: const Text('ملخص يومي 7:30 صباحاً'),
          subtitle: const Text('إشعار يفتح رفيق، والمحتوى يبقى على الجهاز'),
          value: dailySummaryOn,
          onChanged: onDailySummary,
        ),
        ListTile(
          leading: const Icon(Icons.today_outlined),
          title: const Text('ملخص اليوم الآن'),
          onTap: onShowSummary,
        ),
        const Padding(
          padding: EdgeInsets.fromLTRB(16, 4, 16, 8),
          child: Text(
            voiceLimitsNote,
            style: TextStyle(color: RafiqTheme.muted, fontSize: 12),
          ),
        ),
      ],
    );
  }
}
