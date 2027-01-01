/// تصنيف أفعال الوكيل: ما يحتاج بطاقة موافقة قبل التنفيذ.
enum AgentAction { saveMemory, deleteMemory, openLink, readOnly }

bool needsApproval(AgentAction action) => action != AgentAction.readOnly;

/// أمر صريح من المستخدم في المحادثة، أو null لرسالة عادية.
sealed class UserCommand {
  const UserCommand();
}

class SaveCommand extends UserCommand {
  const SaveCommand(this.fact);
  final String fact;
}

class ForgetCommand extends UserCommand {
  const ForgetCommand(this.fact);
  final String fact;
}

UserCommand? parseCommand(String text) {
  final trimmed = text.trim();
  for (final prefix in [
    'احفظ:',
    'احفظ ',
    'تذكّر:',
    'تذكر:',
    'تذكّر ',
    'تذكر ',
  ]) {
    if (trimmed.startsWith(prefix)) {
      final fact = trimmed.substring(prefix.length).trim();
      if (fact.isNotEmpty) return SaveCommand(fact);
    }
  }
  for (final prefix in ['انسَ:', 'انس:', 'انسَ ', 'انس ']) {
    if (trimmed.startsWith(prefix)) {
      final fact = trimmed.substring(prefix.length).trim();
      if (fact.isNotEmpty) return ForgetCommand(fact);
    }
  }
  return null;
}

/// أمر بحث صريح: «ابحث عن ...» موافقة المستخدم نفسه على
/// مغادرة الاستعلام إلى DuckDuckGo.
class SearchCommand extends UserCommand {
  const SearchCommand(this.query);
  final String query;
}

class SummaryCommand extends UserCommand {
  const SummaryCommand();
}

UserCommand? parseSearchOrSummary(String text) {
  final trimmed = text.trim();
  if (trimmed == 'ملخص اليوم' || trimmed == 'ملخصي اليوم') {
    return const SummaryCommand();
  }
  for (final prefix in ['ابحث عن ', 'ابحث: ', 'ابحث ']) {
    if (trimmed.startsWith(prefix)) {
      final query = trimmed.substring(prefix.length).trim();
      if (query.isNotEmpty) return SearchCommand(query);
    }
  }
  return null;
}
