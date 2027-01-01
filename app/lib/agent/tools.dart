import '../memory/memory_search.dart';
import '../memory/memory_store.dart';
import '../reminders/notifications.dart';
import '../reminders/reminder.dart';
import '../reminders/reminder_store.dart';
import '../search/web_search.dart';
import 'calculator.dart';

/// تعريفات أدوات Gemini. الحفظ والحذف يمران ببطاقة موافقة
/// يعرضها التطبيق؛ القراءة والحساب والوقت لا تمر.
const agentTools = <Map<String, Object?>>[
  {
    'name': 'remember',
    'description':
        'اطلب حفظ معلومة دائمة عن المستخدم. يعرض التطبيق بطاقة '
        'موافقة قبل الحفظ، فلا تدّعِ الحفظ قبل نتيجة الأداة.',
    'parameters': {
      'type': 'object',
      'properties': {
        'fact': {'type': 'string'},
      },
      'required': ['fact'],
    },
  },
  {
    'name': 'forget',
    'description':
        'اطلب حذف معلومة من الذاكرة بنصها. يعرض التطبيق بطاقة '
        'موافقة قبل الحذف.',
    'parameters': {
      'type': 'object',
      'properties': {
        'fact': {'type': 'string'},
      },
      'required': ['fact'],
    },
  },
  {
    'name': 'search_memory',
    'description': 'ابحث في ذاكرة المستخدم عن حقائق تتصل بسؤاله.',
    'parameters': {
      'type': 'object',
      'properties': {
        'query': {'type': 'string'},
      },
      'required': ['query'],
    },
  },
  {
    'name': 'get_datetime',
    'description': 'الوقت والتاريخ الحاليان على جهاز المستخدم.',
    'parameters': {'type': 'object', 'properties': <String, Object?>{}},
  },
  {
    'name': 'add_reminder',
    'description':
        'اطلب تذكيراً بإشعار نظام. يعرض التطبيق بطاقة موافقة '
        'بالنص والوقت قبل الجدولة. الوقت ISO 8601 محلي.',
    'parameters': {
      'type': 'object',
      'properties': {
        'text': {'type': 'string'},
        'due_iso': {'type': 'string'},
      },
      'required': ['text', 'due_iso'],
    },
  },
  {
    'name': 'list_reminders',
    'description': 'اعرض تذكيرات المستخدم المحفوظة ومواعيدها.',
    'parameters': {'type': 'object', 'properties': <String, Object?>{}},
  },
  {
    'name': 'cancel_reminder',
    'description':
        'اطلب إلغاء تذكير برقمه من list_reminders. بطاقة موافقة قبل الإلغاء.',
    'parameters': {
      'type': 'object',
      'properties': {
        'id': {'type': 'integer'},
      },
      'required': ['id'],
    },
  },
  {
    'name': 'daily_summary',
    'description': 'ملخص اليوم من تذكيرات الجهاز وذاكرته، بلا تقويم خارجي.',
    'parameters': {'type': 'object', 'properties': <String, Object?>{}},
  },
  {
    'name': 'web_search',
    'description':
        'ابحث في الويب عبر DuckDuckGo. الاستعلام يغادر الجهاز، '
        'فبطاقة موافقة تعرضه حرفياً قبل البحث. اذكر المصادر بروابطها.',
    'parameters': {
      'type': 'object',
      'properties': {
        'query': {'type': 'string'},
      },
      'required': ['query'],
    },
  },
  {
    'name': 'calculate',
    'description': 'احسب تعبيراً رياضياً بدقة، مثل (15*4)/3 أو sqrt(2).',
    'parameters': {
      'type': 'object',
      'properties': {
        'expression': {'type': 'string'},
      },
      'required': ['expression'],
    },
  },
];

bool toolNeedsApproval(String name) =>
    name == 'remember' ||
    name == 'forget' ||
    name == 'add_reminder' ||
    name == 'cancel_reminder' ||
    name == 'web_search';

/// عنوان بطاقة الموافقة وتفصيلها الحرفي من وسيطات الأداة.
(String, String) approvalText(String name, Map<String, Object?> args) {
  final fact = '${args['fact'] ?? ''}';
  return switch (name) {
    'remember' => ('حفظ في الذاكرة؟', 'سيُحفظ مشفراً على جهازك:\n$fact'),
    'forget' => ('حذف من الذاكرة؟', 'سيُحذف نهائياً:\n$fact'),
    'add_reminder' => (
      'جدولة تذكير؟',
      'سيُحفظ مشفراً ويُجدول إشعار نظام:\n'
          '${args['text'] ?? ''}\nفي ${args['due_iso'] ?? ''}',
    ),
    'cancel_reminder' => (
      'إلغاء تذكير؟',
      'سيُلغى التذكير رقم ${args['id'] ?? ''} وإشعاره.',
    ),
    'web_search' => (
      'بحث في الويب؟',
      'سيغادر هذا الاستعلام جهازك إلى DuckDuckGo:\n'
          '${args['query'] ?? ''}',
    ),
    _ => ('تنفيذ أداة؟', '$name: $args'),
  };
}

typedef ApprovalAsk = Future<bool> Function(
  String name,
  Map<String, Object?> args,
);

/// منفذ الأدوات على الجهاز. الرفض نتيجة صريحة تأمر النموذج
/// ألا يعيد الطلب في الرد نفسه.
class ToolExecutor {
  ToolExecutor({
    required this.memory,
    required this.approve,
    this.reminders,
    this.scheduler,
    this.search,
  });
  final MemoryStore memory;
  final ApprovalAsk approve;
  final ReminderStore? reminders;
  final NotificationScheduler? scheduler;
  final WebSearch? search;

  Future<Map<String, Object?>> run(
    String name,
    Map<String, Object?> args,
  ) async {
    if (toolNeedsApproval(name) && !await approve(name, args)) {
      return {
        'declined': true,
        'error':
            'رفض المستخدم هذا الإجراء في بطاقة الموافقة. '
            'لا تعيد طلبه في هذا الرد.',
      };
    }
    try {
      return switch (name) {
        'remember' => await _remember('${args['fact'] ?? ''}'),
        'forget' => await _forget('${args['fact'] ?? ''}'),
        'search_memory' => {
          'facts': searchMemory(await memory.load(), '${args['query'] ?? ''}'),
        },
        'get_datetime' => {
          'iso': DateTime.now().toIso8601String(),
          'timezone': DateTime.now().timeZoneName,
        },
        'calculate' => {'result': calculate('${args['expression'] ?? ''}')},
        'add_reminder' => await _addReminder(args),
        'list_reminders' => {
          'reminders': [
            for (final r in await _reminderStore().load())
              {'id': r.id, 'text': r.text, 'due': r.due.toIso8601String()},
          ],
        },
        'cancel_reminder' => await _cancelReminder(args),
        'daily_summary' => {
          'summary': buildDailySummary(
            reminders: await _reminderStore().load(),
            memoryCount: (await memory.load()).length,
          ),
        },
        'web_search' => await _webSearch(args),
        _ => {'error': 'أداة غير معروفة'},
      };
    } on Object catch (error) {
      return {'error': '$error'};
    }
  }

  Future<Map<String, Object?>> _remember(String fact) async {
    if (fact.trim().isEmpty) return {'error': 'حقيقة فارغة'};
    await memory.add(fact.trim());
    return {'saved': fact.trim()};
  }

  ReminderStore _reminderStore() =>
      reminders ?? (throw StateError('التذكيرات غير مهيأة في هذه النسخة.'));

  Future<Map<String, Object?>> _addReminder(Map<String, Object?> args) async {
    final text = '${args['text'] ?? ''}'.trim();
    final due = DateTime.tryParse('${args['due_iso'] ?? ''}');
    if (text.isEmpty || due == null) {
      return {'error': 'نص أو وقت تذكير غير صالح.'};
    }
    if (!due.isAfter(DateTime.now())) {
      return {'error': 'وقت التذكير في الماضي.'};
    }
    final reminder = await _reminderStore().add(text, due);
    final scheduled = scheduler == null
        ? const ScheduleResult(false, 'لا مجدول إشعارات في هذه النسخة.')
        : await scheduler!.schedule(reminder);
    return {
      'saved': reminder.text,
      'due': reminder.due.toIso8601String(),
      'notification_scheduled': scheduled.ok,
      if (!scheduled.ok) 'notification_note': scheduled.reason,
    };
  }

  Future<Map<String, Object?>> _cancelReminder(
    Map<String, Object?> args,
  ) async {
    final id = args['id'];
    if (id is! int) return {'error': 'رقم تذكير غير صالح.'};
    final removed = await _reminderStore().remove(id);
    if (removed) await scheduler?.cancel(id);
    return {'removed': removed};
  }

  Future<Map<String, Object?>> _webSearch(Map<String, Object?> args) async {
    final engine = search;
    if (engine == null) return {'error': 'بحث الويب غير مهيأ.'};
    final result = await engine.search('${args['query'] ?? ''}');
    return {
      'answer': result.answer,
      'sources': [
        for (final source in result.sources)
          {'title': source.title, 'url': source.url},
      ],
    };
  }

  Future<Map<String, Object?>> _forget(String fact) async {
    final removed = await memory.remove(fact.trim());
    return {'removed': removed};
  }
}
