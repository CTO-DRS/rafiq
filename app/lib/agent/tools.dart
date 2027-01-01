import '../memory/memory_search.dart';
import '../memory/memory_store.dart';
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
    name == 'remember' || name == 'forget';

/// عنوان بطاقة الموافقة وتفصيلها الحرفي من وسيطات الأداة.
(String, String) approvalText(String name, Map<String, Object?> args) {
  final fact = '${args['fact'] ?? ''}';
  return switch (name) {
    'remember' => ('حفظ في الذاكرة؟', 'سيُحفظ مشفراً على جهازك:\n$fact'),
    'forget' => ('حذف من الذاكرة؟', 'سيُحذف نهائياً:\n$fact'),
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
  ToolExecutor({required this.memory, required this.approve});
  final MemoryStore memory;
  final ApprovalAsk approve;

  Future<Map<String, Object?>> run(
    String name,
    Map<String, Object?> args,
  ) async {
    if (toolNeedsApproval(name) && !await approve(name, args)) {
      return {
        'declined': true,
        'error': 'رفض المستخدم هذا الإجراء في بطاقة الموافقة. '
            'لا تعيد طلبه في هذا الرد.',
      };
    }
    try {
      return switch (name) {
        'remember' => await _remember('${args['fact'] ?? ''}'),
        'forget' => await _forget('${args['fact'] ?? ''}'),
        'search_memory' => {
            'facts': searchMemory(
              await memory.load(),
              '${args['query'] ?? ''}',
            ),
          },
        'get_datetime' => {
            'iso': DateTime.now().toIso8601String(),
            'timezone': DateTime.now().timeZoneName,
          },
        'calculate' => {
            'result': calculate('${args['expression'] ?? ''}'),
          },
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

  Future<Map<String, Object?>> _forget(String fact) async {
    final removed = await memory.remove(fact.trim());
    return {'removed': removed};
  }
}
