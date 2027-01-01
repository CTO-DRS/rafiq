import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';

import '../theme.dart';

/// خلفية أورورا هادئة: تدرج ونجوم خفيفة، بلا أي دائرة وسطى.
class AuroraBackground extends StatelessWidget {
  const AuroraBackground({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Color(0xFF0B1530), RafiqTheme.bg, Color(0xFF05070D)],
          stops: [0, 0.45, 1],
        ),
      ),
      child: CustomPaint(painter: const _AuroraPainter(), child: child),
    );
  }
}

class _AuroraPainter extends CustomPainter {
  const _AuroraPainter();

  @override
  void paint(Canvas canvas, Size size) {
    // وهج علوي ممتد بعرض الشاشة، لا شكل دائري في الوسط.
    final glow = Paint()
      ..shader = ui.Gradient.linear(
        Offset.zero,
        Offset(size.width, size.height * 0.42),
        [
          RafiqTheme.accent.withValues(alpha: 0.16),
          RafiqTheme.accent2.withValues(alpha: 0.05),
          Colors.transparent,
        ],
        [0, 0.55, 1],
      );
    canvas.drawRect(
      Rect.fromLTWH(0, 0, size.width, size.height * 0.42),
      glow,
    );
    final star = Paint()..color = Colors.white.withValues(alpha: 0.35);
    final random = math.Random(42);
    for (var i = 0; i < 46; i++) {
      final x = random.nextDouble() * size.width;
      final y = random.nextDouble() * size.height * 0.72;
      canvas.drawCircle(Offset(x, y), i % 7 == 0 ? 1.3 : 0.7, star);
    }
  }

  @override
  bool shouldRepaint(_AuroraPainter oldDelegate) => false;
}

/// بطاقة زجاجية خفيفة بلا مكتبة وبلا تكلفة تصيير عالية.
class GlassCard extends StatelessWidget {
  const GlassCard({
    super.key,
    required this.child,
    this.padding = EdgeInsets.zero,
    this.radius = 24,
    this.gradientBorder = false,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final double radius;
  final bool gradientBorder;

  @override
  Widget build(BuildContext context) {
    final inner = Container(
      padding: padding,
      decoration: BoxDecoration(
        color: RafiqTheme.surface.withValues(alpha: 0.88),
        borderRadius: BorderRadius.circular(radius),
        border: gradientBorder
            ? null
            : Border.all(color: RafiqTheme.line.withValues(alpha: 0.9)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.35),
            blurRadius: 24,
            offset: const Offset(0, 10),
          ),
        ],
      ),
      child: Material(type: MaterialType.transparency, child: child),
    );
    if (!gradientBorder) return inner;
    return Container(
      padding: const EdgeInsets.all(1.2),
      decoration: BoxDecoration(
        gradient: RafiqTheme.brandGradient,
        borderRadius: BorderRadius.circular(radius + 1.2),
        boxShadow: [
          BoxShadow(
            color: RafiqTheme.accent.withValues(alpha: 0.22),
            blurRadius: 28,
            offset: const Offset(0, 10),
          ),
        ],
      ),
      child: inner,
    );
  }
}

/// أفاتار رفيق بتدرج الهوية ونقطة حالة.
class RafiqAvatar extends StatelessWidget {
  const RafiqAvatar({
    super.key,
    this.size = PixelBudget.avatarSize,
    this.choice = 0,
  });
  final double size;
  final int choice;

  @override
  Widget build(BuildContext context) {
    return Stack(
      clipBehavior: Clip.none,
      children: [
        Container(
          width: size,
          height: size,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            gradient: LinearGradient(
              colors: rafiqAvatarChoices[
                      choice.clamp(0, rafiqAvatarChoices.length - 1)]
                  .colors,
            ),
          ),
          child: Icon(
            rafiqAvatarChoices[choice.clamp(0, rafiqAvatarChoices.length - 1)]
                .icon,
            size: size * 0.55,
            color: Colors.white,
          ),
        ),
        PositionedDirectional(
          end: -1,
          bottom: -1,
          child: Container(
            width: 11,
            height: 11,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: const Color(0xFF34D399),
              border: Border.all(color: RafiqTheme.bg, width: 2),
            ),
          ),
        ),
      ],
    );
  }
}

/// دخول ناعم للفقاعات والبطاقات، صفر مع تقليل الحركة.
class RiseIn extends StatelessWidget {
  const RiseIn({super.key, required this.child, this.index = 0});
  final Widget child;
  final int index;

  @override
  Widget build(BuildContext context) {
    final duration = RafiqMotion.of(context, RafiqMotion.normal);
    if (duration == Duration.zero) return child;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: duration + Duration(milliseconds: (index % 5) * 35),
      curve: RafiqMotion.curve,
      builder: (context, value, child) => Opacity(
        opacity: value,
        child: Transform.translate(
          offset: Offset(0, 12 * (1 - value)),
          child: child,
        ),
      ),
      child: child,
    );
  }
}

/// مؤشر كتابة بثلاث نقاط، ثابت مع تقليل الحركة.
class TypingDots extends StatefulWidget {
  const TypingDots({super.key});

  @override
  State<TypingDots> createState() => _TypingDotsState();
}

class _TypingDotsState extends State<TypingDots>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1100),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _controller.stop();
    } else if (!_controller.isAnimating) {
      _controller.repeat();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'رفيق يكتب',
      child: AnimatedBuilder(
        animation: _controller,
        builder: (context, _) => Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (var i = 0; i < 3; i++) ...[
              if (i > 0) const SizedBox(width: 5),
              Transform.translate(
                offset: Offset(
                  0,
                  -3 *
                      math.max(
                        0,
                        math.sin((_controller.value * 2 * math.pi) - i),
                      ),
                ),
                child: Container(
                  width: 7,
                  height: 7,
                  decoration: const BoxDecoration(
                    shape: BoxShape.circle,
                    color: RafiqTheme.accent,
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// عنوان قسم في القائمة الجانبية.
class SectionLabel extends StatelessWidget {
  const SectionLabel(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 18, 16, 6),
      child: Text(
        text,
        style: const TextStyle(
          color: RafiqTheme.muted,
          fontSize: 12,
          fontWeight: FontWeight.w700,
          letterSpacing: 0.4,
        ),
      ),
    );
  }
}

/// خيارات أفاتار رفيق: مرسومة بتدرج وأيقونة، بلا صور خارجية.
class RafiqAvatarChoice {
  const RafiqAvatarChoice(this.name, this.icon, this.colors);
  final String name;
  final IconData icon;
  final List<Color> colors;
}

const rafiqAvatarChoices = <RafiqAvatarChoice>[
  RafiqAvatarChoice('قط سماوي', Icons.pets, [Color(0xFF22D3EE), Color(0xFF818CF8)]),
  RafiqAvatarChoice('روبوت', Icons.smart_toy_outlined, [Color(0xFF38BDF8), Color(0xFF2563EB)]),
  RafiqAvatarChoice('صاروخ', Icons.rocket_launch_outlined, [Color(0xFF818CF8), Color(0xFFC084FC)]),
  RafiqAvatarChoice('شمس', Icons.wb_sunny_outlined, [Color(0xFFFBBF24), Color(0xFFF97316)]),
  RafiqAvatarChoice('قمر', Icons.nightlight_outlined, [Color(0xFF6366F1), Color(0xFF1E3A8A)]),
  RafiqAvatarChoice('ورقة', Icons.eco_outlined, [Color(0xFF34D399), Color(0xFF0EA5E9)]),
  RafiqAvatarChoice('موجة', Icons.waves, [Color(0xFF22D3EE), Color(0xFF0369A1)]),
  RafiqAvatarChoice('برق', Icons.bolt_outlined, [Color(0xFFFACC15), Color(0xFF38BDF8)]),
  RafiqAvatarChoice('نجمة', Icons.auto_awesome_outlined, [Color(0xFFF472B6), Color(0xFF818CF8)]),
  RafiqAvatarChoice('قلب', Icons.favorite_border, [Color(0xFFFB7185), Color(0xFFC084FC)]),
];

/// شريط اختيار الأفاتار: يظهر في الأعلى وفي القائمة الجانبية.
class AvatarPicker extends StatelessWidget {
  const AvatarPicker({
    super.key,
    required this.selected,
    required this.onChanged,
  });
  final int selected;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 64,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        itemCount: rafiqAvatarChoices.length,
        separatorBuilder: (_, _) => const SizedBox(width: 10),
        itemBuilder: (context, index) {
          final choice = rafiqAvatarChoices[index];
          final isSelected = index == selected;
          return Semantics(
            button: true,
            selected: isSelected,
            label: 'أفاتار ${choice.name}',
            child: InkWell(
              key: Key('avatar-choice-$index'),
              customBorder: const CircleBorder(),
              onTap: () => onChanged(index),
              child: AnimatedContainer(
                duration: RafiqMotion.of(context, RafiqMotion.fast),
                width: 52,
                height: 52,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: LinearGradient(colors: choice.colors),
                  border: Border.all(
                    color: isSelected ? Colors.white : Colors.transparent,
                    width: 2.4,
                  ),
                  boxShadow: isSelected
                      ? [
                          BoxShadow(
                            color: choice.colors.first.withValues(alpha: 0.45),
                            blurRadius: 16,
                          ),
                        ]
                      : null,
                ),
                child: Icon(choice.icon, color: Colors.white, size: 26),
              ),
            ),
          );
        },
      ),
    );
  }
}
