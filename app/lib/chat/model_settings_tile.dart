import 'package:material_ui/material_ui.dart';

import '../model/settings.dart';
import '../theme.dart';

/// قسم النموذج في القائمة الجانبية: وضع مجاني مصرح به أو
/// Gemini بمفتاح المستخدم، وتصريح الخصوصية ظاهر قبل الإرسال.
class ModelSettingsTile extends StatelessWidget {
  const ModelSettingsTile({
    super.key,
    required this.settings,
    required this.apiKeyInput,
    required this.onChanged,
  });

  final ModelSettings settings;
  final TextEditingController apiKeyInput;
  final ValueChanged<ModelSettings> onChanged;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const ListTile(
          leading: Icon(Icons.psychology_outlined),
          title: Text('النموذج'),
          subtitle: Text('مجاني مصرح به أو Gemini بمفتاحك'),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: SegmentedButton<ModelMode>(
            segments: const [
              ButtonSegment(value: ModelMode.free, label: Text('مجاني')),
              ButtonSegment(value: ModelMode.gemini, label: Text('Gemini')),
            ],
            selected: {settings.mode},
            onSelectionChanged: (selection) =>
                onChanged(settings.copyWith(mode: selection.first)),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
          child: TextField(
            key: const Key('api-key'),
            controller: apiKeyInput,
            obscureText: true,
            textDirection: TextDirection.ltr,
            decoration: const InputDecoration(
              labelText: 'مفتاح Gemini API',
              hintText: 'يُحفظ في تخزين النظام الآمن',
              border: OutlineInputBorder(),
            ),
            onSubmitted: (value) => onChanged(
              settings.copyWith(
                apiKey: value,
                mode: value.trim().isEmpty
                    ? ModelMode.free
                    : ModelMode.gemini,
              ),
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: Text(
            settings.privacyNote,
            style: const TextStyle(color: RafiqTheme.muted, fontSize: 12),
          ),
        ),
      ],
    );
  }
}
