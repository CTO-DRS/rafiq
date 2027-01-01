import 'package:material_ui/material_ui.dart';

import '../agent/agent_service.dart';
import '../agent/tools.dart' show approvalText;
import '../memory/memory_store.dart';
import '../model/free_client.dart';
import '../model/gemini_client.dart';
import '../model/model_types.dart';
import '../model/settings.dart';
import '../reminders/notifications.dart';
import '../reminders/reminder.dart';
import '../reminders/reminder_store.dart';
import '../search/web_search.dart';
import '../theme.dart';
import '../voice/voice_service.dart';
import 'approval.dart';
import 'model_settings_tile.dart';
import 'reminders_tile.dart';
import 'ui_widgets.dart';

import 'package:shared_preferences/shared_preferences.dart';

class ChatMessage {
  const ChatMessage(this.text, {required this.fromUser});
  final String text;
  final bool fromUser;
}

/// محادثة كاملة وبطاقة كتابة فقط. لا شريط سفلي.
class ChatScreen extends StatefulWidget {
  const ChatScreen({
    super.key,
    this.memory,
    this.initialMessages,
    this.settingsStore,
    this.clientFor,
    this.reminderStore,
    this.scheduler,
    this.webSearch,
    this.voice,
  });

  final MemoryStore? memory;
  final List<ChatMessage>? initialMessages;
  final SettingsStore? settingsStore;

  /// حقن عميل النموذج في الاختبارات والمعاينات بلا شبكة.
  final ModelClient Function(ModelSettings settings)? clientFor;
  final ReminderStore? reminderStore;
  final NotificationScheduler? scheduler;
  final WebSearch? webSearch;
  final VoiceService? voice;

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  late final MemoryStore _memory = widget.memory ?? MemoryStore();
  late final List<ChatMessage> _messages = List.of(
    widget.initialMessages ?? const [],
  );
  final _input = TextEditingController();
  final _scroll = ScrollController();
  List<String> _facts = const [];
  String? _memoryError;
  ModelSettings _settings = const ModelSettings();
  bool _busy = false;
  bool _listening = false;
  bool _dailySummaryOn = false;
  List<Reminder> _reminders = const [];
  late final ReminderStore _reminderStore =
      widget.reminderStore ?? ReminderStore();
  late final NotificationScheduler _scheduler =
      widget.scheduler ?? ChannelNotificationScheduler();
  late final WebSearch _webSearch = widget.webSearch ?? WebSearch();
  late final VoiceService _voice = widget.voice ?? ChannelVoiceService();
  final _apiKeyInput = TextEditingController();
  bool _hasText = false;
  int _avatar = 0;

  @override
  void initState() {
    super.initState();
    _input.addListener(() {
      final has = _input.text.trim().isNotEmpty;
      if (has != _hasText && mounted) setState(() => _hasText = has);
    });
    _loadMemory();
    _loadSettings();
    _loadReminders(reschedule: true);
  }

  Future<void> _loadMemory() async {
    try {
      final facts = await _memory.load();
      if (mounted) setState(() => _facts = facts);
    } on Object {
      if (mounted) {
        setState(
          () => _memoryError = 'تعذّر فتح الذاكرة المشفرة على هذا الجهاز.',
        );
      }
    }
  }

  Future<void> _loadReminders({bool reschedule = false}) async {
    try {
      final reminders = await _reminderStore.load();
      final prefs = await SharedPreferences.getInstance();
      if (!mounted) return;
      setState(() {
        _reminders = reminders;
        _dailySummaryOn = prefs.getBool('rafiq.daily.summary.v1') ?? false;
        _avatar = (prefs.getInt('rafiq.avatar.v1') ?? 0)
            .clamp(0, rafiqAvatarChoices.length - 1);
      });
      // المنبهات لا تنجو من إعادة تشغيل الهاتف؛ فتح التطبيق
      // يعيد جدولة القادم. الماضي يبقى ظاهراً متأخراً لا يُحذف.
      for (final reminder in reminders) {
        if (reschedule && reminder.due.isAfter(DateTime.now())) {
          await _scheduler.schedule(reminder);
        }
      }
    } on Object {
      if (mounted) {
        setState(
          () => _memoryError = 'تعذّر فتح التذكيرات المشفرة على هذا الجهاز.',
        );
      }
    }
  }

  @override
  void dispose() {
    _input.dispose();
    _apiKeyInput.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _reply(String text) {
    setState(() => _messages.add(ChatMessage(text, fromUser: false)));
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) {
        _scroll.jumpTo(_scroll.position.maxScrollExtent);
      }
    });
  }

  Future<bool> _approve(String title, String detail) async {
    final result = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        key: const Key('approval-card'),
        title: Text(title),
        content: Text(detail),
        actions: [
          TextButton(
            autofocus: true,
            onPressed: () => Navigator.pop(context, false),
            child: const Text('لا، ألغِ'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('نعم، نفّذ'),
          ),
        ],
      ),
    );
    return result ?? false;
  }

  SettingsStore get _settingsStore =>
      widget.settingsStore ?? SecureSettingsStore();

  Future<void> _loadSettings() async {
    try {
      final settings = await _settingsStore.load();
      if (!mounted) return;
      setState(() {
        _settings = settings;
        _apiKeyInput.text = settings.apiKey;
      });
    } on Object {
      // إعدادات لا تُقرأ: الوضع المجاني المصرح به يبقى، لا ادعاء آخر.
    }
  }

  Future<void> _saveSettings(ModelSettings settings) async {
    setState(() => _settings = settings);
    await _settingsStore.save(settings);
  }

  Future<void> _saveAvatar(int index) async {
    setState(() => _avatar = index);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setInt('rafiq.avatar.v1', index);
  }

  void _pickAvatar() {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: RafiqTheme.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(0, 18, 0, 22),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Padding(
                padding: EdgeInsets.symmetric(horizontal: 20),
                child: Text(
                  'اختر أفاتار رفيق',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                ),
              ),
              const SizedBox(height: 14),
              AvatarPicker(
                selected: _avatar,
                onChanged: (index) {
                  _saveAvatar(index);
                  Navigator.pop(context);
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  ModelClient _client() {
    final injected = widget.clientFor;
    if (injected != null) return injected(_settings);
    return _settings.isFree
        ? FreeClient()
        : GeminiClient(apiKey: _settings.apiKey, model: _settings.model);
  }

  Future<void> _modelReply() async {
    final history = [
      for (final message in _messages.skip(
        _messages.length > 24 ? _messages.length - 24 : 0,
      ))
        Turn(message.fromUser ? 'user' : 'model', message.text),
    ];
    setState(() {
      _busy = true;
      _messages.add(const ChatMessage('', fromUser: false));
    });
    final index = _messages.length - 1;
    final agent = AgentService(
      client: _client(),
      memory: _memory,
      reminders: _reminderStore,
      scheduler: _scheduler,
      search: _webSearch,
      useTools: !_settings.isFree,
      approve: (name, args) async {
        final (title, detail) = approvalText(name, args);
        return _approve(title, detail);
      },
    );
    try {
      await for (final chunk in agent.reply(history)) {
        if (!mounted) return;
        setState(() {
          _messages[index] = ChatMessage(
            _messages[index].text + chunk,
            fromUser: false,
          );
        });
        _scrollToEnd();
      }
      if (_messages[index].text.trim().isEmpty) {
        setState(() {
          _messages[index] = const ChatMessage(
            'وصل رد فارغ من النموذج. جرّب مرة أخرى.',
            fromUser: false,
          );
        });
      }
    } on Object catch (error) {
      if (!mounted) return;
      setState(() {
        _messages[index] = ChatMessage(
          friendlyModelError(error),
          fromUser: false,
        );
      });
    } finally {
      if (mounted) setState(() => _busy = false);
      await _loadMemory();
    }
  }

  void _scrollToEnd() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) {
        _scroll.jumpTo(_scroll.position.maxScrollExtent);
      }
    });
  }

  Future<void> _send() async {
    final text = _input.text.trim();
    if (text.isEmpty || _busy) return;
    _input.clear();
    setState(() => _messages.add(ChatMessage(text, fromUser: true)));
    try {
      final reminder = parseReminderCommand(text);
      if (reminder != null) {
        final saved = await _reminderStore.add(reminder.text, reminder.due);
        final scheduled = await _scheduler.schedule(saved);
        await _loadReminders();
        _reply(
          scheduled.ok
              ? 'ذكّرتك: ${saved.text} في '
                    '${saved.due.year}/${saved.due.month}/${saved.due.day} '
                    '${saved.due.hour.toString().padLeft(2, '0')}:'
                    '${saved.due.minute.toString().padLeft(2, '0')} '
                    'بإشعار نظام.'
              : 'حفظت التذكير مشفراً: ${saved.text}. '
                    'لكن ${scheduled.reason}',
        );
        return;
      }
    } on FormatException catch (error) {
      _reply(error.message);
      return;
    }
    switch (parseSearchOrSummary(text)) {
      case SummaryCommand():
        _reply(
          buildDailySummary(
            reminders: await _reminderStore.load(),
            memoryCount: (await _memory.load()).length,
          ),
        );
        return;
      case SearchCommand(:final query):
        setState(() => _busy = true);
        try {
          final result = await _webSearch.search(query);
          _reply(result.display);
        } on Object {
          _reply('تعذّر بحث الويب الآن. تحقق من الاتصال وجرّب أخرى.');
        } finally {
          if (mounted) setState(() => _busy = false);
        }
        return;
      case null:
      case SaveCommand():
      case ForgetCommand():
        break;
    }
    switch (parseCommand(text)) {
      case SaveCommand(:final fact):
        if (!await _approve(
          'حفظ في الذاكرة؟',
          'سيُحفظ مشفراً على جهازك:\n$fact',
        )) {
          _reply('لم أحفظ شيئاً.');
          return;
        }
        await _memory.add(fact);
        await _loadMemory();
        _reply('حفظته في ذاكرتك المشفرة على هذا الجهاز.');
      case ForgetCommand(:final fact):
        if (!await _approve('حذف من الذاكرة؟', 'سيُحذف نهائياً:\n$fact')) {
          _reply('لم أحذف شيئاً.');
          return;
        }
        final removed = await _memory.remove(fact);
        await _loadMemory();
        _reply(removed ? 'حذفته من الذاكرة.' : 'لم أجده في الذاكرة أصلاً.');
      case null:
      case SearchCommand():
      case SummaryCommand():
        await _modelReply();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      drawer: _drawer(context),
      body: AuroraBackground(
        child: SafeArea(
        child: Column(
          children: [
            _header(context),
            Expanded(child: _messages.isEmpty ? _welcome(context) : _list()),
            if (_memoryError != null)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Text(
                  _memoryError!,
                  style: const TextStyle(color: Colors.redAccent),
                ),
              ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 2, 16, 0),
              child: Text(
                _settings.privacyNote,
                key: const Key('privacy-note'),
                style: const TextStyle(color: RafiqTheme.muted, fontSize: 11),
              ),
            ),
            _composer(),
          ],
          ),
        ),
      ),
    );
  }

  Widget _header(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
      child: GlassCard(
        radius: 999,
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
        child: SizedBox(
          height: PixelBudget.headerHeight - 16,
          child: Row(
            children: [
              Builder(
                builder: (context) => IconButton(
                  iconSize: 24,
                  constraints: const BoxConstraints.tightFor(
                    width: PixelBudget.touchTarget,
                    height: PixelBudget.touchTarget,
                  ),
                  tooltip: 'القائمة',
                  icon: const Icon(Icons.menu),
                  onPressed: () => Scaffold.of(context).openDrawer(),
                ),
              ),
              InkWell(
                key: const Key('header-avatar'),
                customBorder: const CircleBorder(),
                onTap: _pickAvatar,
                child: RafiqAvatar(choice: _avatar),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'رفيق',
                      style: TextStyle(
                        fontSize: 16,
                        height: 1.15,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    Text(
                      _settings.isFree
                          ? 'مجاني · عبر Pollinations'
                          : 'Gemini · بمفتاحك',
                      style: const TextStyle(
                        color: RafiqTheme.muted,
                        fontSize: 11,
                        height: 1.15,
                      ),
                    ),
                  ],
                ),
              ),
              IconButton(
                constraints: const BoxConstraints.tightFor(
                  width: PixelBudget.touchTarget,
                  height: PixelBudget.touchTarget,
                ),
                tooltip: 'محادثة جديدة',
                icon: const Icon(Icons.add),
                onPressed: () => setState(_messages.clear),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _welcome(BuildContext context) {
    const suggestions = [
      'ذكرني بعد ساعة بالدواء',
      'ملخص اليوم',
      'ابحث عن عاصمة السعودية',
      'احفظ: أحب القهوة العربية',
    ];
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 28, 20, 16),
      children: [
        RiseIn(
          child: Row(
            children: [
              RafiqAvatar(size: 52, choice: _avatar),
              const SizedBox(width: 12),
              const Expanded(
                child: Text(
                  'اختر أفاتاري',
                  style: TextStyle(
                    color: RafiqTheme.muted,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        RiseIn(
          index: 1,
          child: AvatarPicker(selected: _avatar, onChanged: _saveAvatar),
        ),
        const SizedBox(height: 24),
        const RiseIn(
          child: Text(
            'أهلاً، أنا رفيق',
            style: TextStyle(fontSize: 30, fontWeight: FontWeight.w800),
          ),
        ),
        const SizedBox(height: 8),
        const RiseIn(
          index: 1,
          child: Text(
            'مساعدك الشخصي. ذاكرتك مشفرة على جهازك، '
            'ولا فعل مدمر أو خارجي بلا موافقتك.',
            style: TextStyle(color: RafiqTheme.muted, fontSize: 15, height: 1.6),
          ),
        ),
        const SizedBox(height: 22),
        for (var i = 0; i < suggestions.length; i++)
          RiseIn(
            index: i + 2,
            child: Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: GlassCard(
                radius: 18,
                child: ListTile(
                  minTileHeight: PixelBudget.touchTarget,
                  leading: const Icon(
                    Icons.auto_awesome_outlined,
                    color: RafiqTheme.accent,
                  ),
                  title: Text(suggestions[i]),
                  trailing: const Icon(
                    Icons.arrow_outward,
                    size: 18,
                    color: RafiqTheme.muted,
                  ),
                  // الاقتراح يملأ خانة الكتابة فقط، والإرسال بيدك.
                  onTap: () {
                    _input.text = suggestions[i];
                    _input.selection = TextSelection.collapsed(
                      offset: suggestions[i].length,
                    );
                  },
                ),
              ),
            ),
          ),
      ],
    );
  }

  Widget _list() {
    return ListView.builder(
      controller: _scroll,
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 8),
      itemCount: _messages.length,
      itemBuilder: (context, index) {
        final message = _messages[index];
        final typing = !message.fromUser && message.text.isEmpty && _busy;
        return RiseIn(
          index: index,
          child: Align(
            alignment: message.fromUser
                ? AlignmentDirectional.centerEnd
                : AlignmentDirectional.centerStart,
            child: Container(
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 11),
              constraints: BoxConstraints(
                maxWidth: PixelBudget.bubbleWidth(MediaQuery.sizeOf(context)),
              ),
              decoration: BoxDecoration(
                gradient: message.fromUser ? RafiqTheme.bubbleGradient : null,
                color: message.fromUser
                    ? null
                    : RafiqTheme.surface.withValues(alpha: 0.92),
                border: Border.all(
                  color: message.fromUser
                      ? RafiqTheme.accent.withValues(alpha: 0.45)
                      : RafiqTheme.line,
                ),
                borderRadius: BorderRadiusDirectional.only(
                  topStart: const Radius.circular(20),
                  topEnd: const Radius.circular(20),
                  bottomStart: Radius.circular(message.fromUser ? 20 : 6),
                  bottomEnd: Radius.circular(message.fromUser ? 6 : 20),
                ),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.25),
                    blurRadius: 16,
                    offset: const Offset(0, 6),
                  ),
                ],
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (typing)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 4),
                      child: TypingDots(),
                    )
                  else
                    SelectableText(
                      message.text,
                      style: const TextStyle(fontSize: 15, height: 1.55),
                    ),
                  if (!message.fromUser && message.text.trim().isNotEmpty)
                    IconButton(
                      constraints: const BoxConstraints.tightFor(
                        width: PixelBudget.touchTarget,
                        height: PixelBudget.touchTarget,
                      ),
                      tooltip: 'استمع للرد',
                      icon: const Icon(Icons.volume_up_outlined, size: 20),
                      onPressed: () => _speak(message.text),
                    ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _composer() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        PixelBudget.composerMargin,
        6,
        PixelBudget.composerMargin,
        10,
      ),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(
            maxWidth: PixelBudget.composerMaxWidth,
          ),
          child: GlassCard(
            key: const Key('composer'),
            radius: 28,
            gradientBorder: _hasText,
            padding: const EdgeInsets.fromLTRB(8, 6, 14, 6),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Expanded(
                  child: TextField(
                    controller: _input,
                    minLines: 1,
                    maxLines: 5,
                    textInputAction: TextInputAction.send,
                    onSubmitted: (_) => _send(),
                    style: const TextStyle(fontSize: 16, height: 1.45),
                    decoration: const InputDecoration(
                      hintText: 'كيف يمكنني مساعدتك؟',
                      border: InputBorder.none,
                      enabledBorder: InputBorder.none,
                      focusedBorder: InputBorder.none,
                      filled: false,
                    ),
                  ),
                ),
                IconButton(
                  key: const Key('mic-button'),
                  constraints: const BoxConstraints.tightFor(
                    width: PixelBudget.touchTarget,
                    height: PixelBudget.touchTarget,
                  ),
                  tooltip: 'إدخال صوتي يملأ الخانة ولا يرسل',
                  icon: Icon(
                    _listening ? Icons.mic : Icons.mic_none,
                    color: _listening ? RafiqTheme.accent : null,
                  ),
                  onPressed: _busy || _listening ? null : _listen,
                ),
                AnimatedScale(
                  scale: _hasText || _busy ? 1 : 0.92,
                  duration: RafiqMotion.of(context, RafiqMotion.fast),
                  curve: RafiqMotion.curve,
                  child: Container(
                    width: PixelBudget.touchTarget,
                    height: PixelBudget.touchTarget,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: _hasText || _busy
                          ? RafiqTheme.brandGradient
                          : null,
                      color: _hasText || _busy
                          ? null
                          : RafiqTheme.surface2,
                    ),
                    child: IconButton(
                      constraints: const BoxConstraints.tightFor(
                        width: PixelBudget.touchTarget,
                        height: PixelBudget.touchTarget,
                      ),
                      tooltip: 'إرسال',
                      icon: _busy
                          ? const SizedBox(
                              width: 20,
                              height: 20,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : Icon(
                              Icons.arrow_upward,
                              color: _hasText
                                  ? Colors.white
                                  : RafiqTheme.muted,
                            ),
                      onPressed: _busy ? null : _send,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _listen() async {
    if (!await _voice.available()) {
      _reply('الصوت غير متاح هنا. $voiceLimitsNote');
      return;
    }
    setState(() => _listening = true);
    final heard = await _voice.listen();
    if (!mounted) return;
    setState(() => _listening = false);
    if (heard == null) {
      _reply('لم أسمع نصاً واضحاً. جرّب قرب الميكروفون.');
      return;
    }
    // يملأ الخانة فقط؛ الإرسال بزر الإرسال كما كل نص.
    _input.text = heard;
    _input.selection = TextSelection.collapsed(offset: heard.length);
  }

  Future<void> _speak(String text) async {
    if (!await _voice.speak(text)) {
      _reply('النطق غير متاح هنا. $voiceLimitsNote');
    }
  }

  Widget _drawer(BuildContext context) {
    return Drawer(
      child: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            GlassCard(
              radius: 20,
              padding: EdgeInsets.symmetric(horizontal: 6, vertical: 6),
              child: ListTile(
                leading: RafiqAvatar(size: 44, choice: _avatar),
                title: const Text(
                  'رفيق',
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                subtitle: const Text('من CTO.DRS'),
              ),
            ),
            const SectionLabel('الأفاتار'),
            AvatarPicker(selected: _avatar, onChanged: _saveAvatar),
            const SectionLabel('المحادثة'),
            ListTile(
              leading: const Icon(Icons.add_comment_outlined),
              title: const Text('محادثة جديدة'),
              onTap: () {
                setState(_messages.clear);
                Navigator.pop(context);
              },
            ),
            const SectionLabel('النموذج والخصوصية'),
            ModelSettingsTile(
              settings: _settings,
              apiKeyInput: _apiKeyInput,
              onChanged: _saveSettings,
            ),
            const SectionLabel('التذكيرات والصوت'),
            RemindersTile(
              reminders: _reminders,
              dailySummaryOn: _dailySummaryOn,
              onShowSummary: () async {
                Navigator.pop(context);
                _reply(
                  buildDailySummary(
                    reminders: await _reminderStore.load(),
                    memoryCount: (await _memory.load()).length,
                  ),
                );
              },
              onDailySummary: (on) async {
                final prefs = await SharedPreferences.getInstance();
                if (on) {
                  final result = await _scheduler.scheduleDailySummary();
                  if (!result.ok) {
                    _reply('لم يُجدول الملخص اليومي. ${result.reason}');
                    return;
                  }
                } else {
                  await _scheduler.cancelDailySummary();
                }
                await prefs.setBool('rafiq.daily.summary.v1', on);
                if (mounted) setState(() => _dailySummaryOn = on);
              },
              onDelete: (reminder) async {
                Navigator.pop(context);
                if (!await _approve(
                  'إلغاء تذكير؟',
                  'سيُلغى نهائياً:\n${reminder.text}',
                )) {
                  return;
                }
                await _reminderStore.remove(reminder.id);
                await _scheduler.cancel(reminder.id);
                await _loadReminders();
                _reply('ألغيت التذكير: ${reminder.text}');
              },
            ),
            const SectionLabel('الذاكرة'),
            const ListTile(
              leading: Icon(Icons.lock_outline),
              title: Text('الذاكرة المشفرة'),
              subtitle: Text('على هذا الجهاز فقط'),
            ),
            if (_facts.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(horizontal: 16),
                child: Text(
                  'لا شيء محفوظ بعد. اكتب «احفظ: ...» في المحادثة.',
                  style: TextStyle(color: RafiqTheme.muted),
                ),
              )
            else
              for (final fact in _facts)
                ListTile(
                  dense: true,
                  title: Text(fact),
                  trailing: IconButton(
                    tooltip: 'حذف',
                    icon: const Icon(Icons.delete_outline),
                    onPressed: () async {
                      Navigator.pop(context);
                      if (!await _approve(
                        'حذف من الذاكرة؟',
                        'سيُحذف نهائياً:\n$fact',
                      )) {
                        return;
                      }
                      await _memory.remove(fact);
                      await _loadMemory();
                    },
                  ),
                ),
          ],
        ),
      ),
    );
  }
}
