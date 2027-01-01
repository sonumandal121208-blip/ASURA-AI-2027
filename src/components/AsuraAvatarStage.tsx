import type { AppearancePreset, AsuraEmotion, EmotionMeta } from "../lib/asuraPersonas";
import { EMOTIONS } from "../lib/asuraPersonas";

interface AsuraAvatarStageProps {
  appearance: AppearancePreset;
  emotion: AsuraEmotion;
  isSpeaking?: boolean;
  isListening?: boolean;
  isThinking?: boolean;
  size?: "sm" | "lg";
  lang?: "en" | "hi";
  showCaption?: boolean;
}

/**
 * Computes exact SVG brow, eye, and mouth geometry for each of the 12 live emotion states.
 * Lightweight SVG + compositor-only CSS transforms for high frame rate and low battery use on Android.
 */
function getFacialGeometry(emotion: AsuraEmotion) {
  switch (emotion) {
    case "love":
      return {
        browLeft: "M68 83 Q78 76 89 80",
        browRight: "M111 80 Q122 76 132 83",
        eyeType: "arc_happy" as const,
        mouthPath: "M82 122 Q100 137 118 122",
        showBlush: true,
        showHearts: true,
        showTears: false,
      };
    case "happiness":
      return {
        browLeft: "M68 80 Q79 73 90 78",
        browRight: "M110 78 Q121 73 132 80",
        eyeType: "arc_happy" as const,
        mouthPath: "M79 120 Q100 140 121 120",
        showBlush: true,
        showHearts: false,
        showTears: false,
      };
    case "excitement":
      return {
        browLeft: "M67 74 Q79 67 90 74",
        browRight: "M110 74 Q121 67 133 74",
        eyeType: "wide" as const,
        mouthPath: "M81 119 Q100 143 119 119 Z",
        showBlush: true,
        showHearts: false,
        showTears: false,
      };
    case "playful":
      return {
        browLeft: "M68 78 Q79 72 90 78",
        browRight: "M110 82 Q121 79 132 76",
        eyeType: "wink" as const,
        mouthPath: "M84 124 Q103 136 120 118",
        showBlush: true,
        showHearts: false,
        showTears: false,
      };
    case "sadness":
      return {
        browLeft: "M69 85 Q80 80 90 76",
        browRight: "M110 76 Q120 80 131 85",
        eyeType: "soft" as const,
        mouthPath: "M84 129 Q100 118 116 129",
        showBlush: false,
        showHearts: false,
        showTears: true,
      };
    case "concern":
      return {
        browLeft: "M68 83 Q80 78 90 74",
        browRight: "M110 74 Q120 78 132 83",
        eyeType: "round" as const,
        mouthPath: "M85 127 Q100 120 115 127",
        showBlush: false,
        showHearts: false,
        showTears: false,
      };
    case "anger":
      return {
        browLeft: "M67 76 L91 87",
        browRight: "M133 76 L109 87",
        eyeType: "sharp" as const,
        mouthPath: "M84 126 Q100 119 116 126",
        showBlush: false,
        showHearts: false,
        showTears: false,
      };
    case "protective":
      return {
        browLeft: "M67 79 L91 85",
        browRight: "M133 79 L109 85",
        eyeType: "visor" as const,
        mouthPath: "M84 125 L116 125",
        showBlush: false,
        showHearts: false,
        showTears: false,
      };
    case "confidence":
      return {
        browLeft: "M68 80 Q79 77 90 81",
        browRight: "M110 79 Q121 74 132 78",
        eyeType: "poised" as const,
        mouthPath: "M84 123 Q102 132 118 120",
        showBlush: false,
        showHearts: false,
        showTears: false,
      };
    case "curiosity":
      return {
        browLeft: "M68 79 Q79 74 90 80",
        browRight: "M110 72 Q121 63 132 71",
        eyeType: "wide" as const,
        mouthPath: "M88 125 Q102 128 114 121",
        showBlush: false,
        showHearts: false,
        showTears: false,
      };
    case "thinking":
      return {
        browLeft: "M69 78 Q79 75 90 80",
        browRight: "M110 75 Q121 69 132 75",
        eyeType: "glance_up" as const,
        mouthPath: "M89 125 L111 124",
        showBlush: false,
        showHearts: false,
        showTears: false,
      };
    case "surprise":
      return {
        browLeft: "M68 72 Q79 65 90 71",
        browRight: "M110 71 Q121 65 132 72",
        eyeType: "wide" as const,
        mouthPath: "M93 126 A7 8 0 1 0 107 126 A7 8 0 1 0 93 126",
        showBlush: false,
        showHearts: false,
        showTears: false,
      };
    default: // idle
      return {
        browLeft: "M69 81 Q79 77 90 80",
        browRight: "M110 80 Q121 77 131 81",
        eyeType: "round" as const,
        mouthPath: "M85 123 Q100 130 115 123",
        showBlush: false,
        showHearts: false,
        showTears: false,
      };
  }
}

export function AsuraAvatarStage({
  appearance,
  emotion,
  isSpeaking = false,
  isListening = false,
  isThinking = false,
  size = "lg",
  lang = "en",
  showCaption = true,
}: AsuraAvatarStageProps) {
  const effectiveEmotion: AsuraEmotion = isThinking && emotion === "idle" ? "thinking" : emotion;
  const emo: EmotionMeta = EMOTIONS[effectiveEmotion] ?? EMOTIONS.idle;
  const face = getFacialGeometry(effectiveEmotion);

  const isCompact = size === "sm";
  const boxClass = isCompact ? "w-20 h-20" : "w-56 h-56 sm:w-64 sm:h-64";
  const gradId = `asura-core-${appearance.id}-${size}`;
  const auraColor = effectiveEmotion === "idle" ? appearance.primaryHex : emo.auraHex;
  const auraColor2 = effectiveEmotion === "idle" ? appearance.secondaryHex : emo.secondaryAuraHex;
  const isAngryOrOriginal =
    effectiveEmotion === "anger" ||
    effectiveEmotion === "protective" ||
    appearance.id === "demon_original" ||
    appearance.id === "dark_guardian";

  return (
    <div className="flex flex-col items-center justify-center gap-2 select-none">
      <div className={`relative ${boxClass} flex items-center justify-center`}>
        {/* Soft emotion-reactive outer radial aura */}
        <div
          className={`absolute inset-1 rounded-full blur-2xl pointer-events-none transition-opacity duration-500 ${
            isSpeaking || isListening ? "asura-core-glow opacity-90" : "opacity-65"
          }`}
          style={{
            background: `radial-gradient(circle, ${auraColor}70 0%, ${auraColor2}38 48%, transparent 74%)`,
          }}
        />

        {/* Animated ripple wave rings on speaking / listening */}
        {!isCompact && (isListening || isSpeaking) && (
          <>
            <span
              className={`absolute inset-6 rounded-full border pointer-events-none ${
                isSpeaking ? "asura-ripple-fast" : "asura-ripple"
              }`}
              style={{ borderColor: isListening ? "rgba(52,211,153,0.6)" : `${auraColor}90` }}
            />
            <span
              className={`absolute inset-6 rounded-full border pointer-events-none ${
                isSpeaking ? "asura-ripple-fast" : "asura-ripple"
              }`}
              style={{
                borderColor: `${auraColor2}75`,
                animationDelay: isSpeaking ? "0.45s" : "0.9s",
              }}
            />
          </>
        )}

        {/* Main SVG Character Avatar + Distinct Appearance Silhouette */}
        <svg
          viewBox="0 0 200 200"
          className={`relative z-10 w-full h-full ${isCompact ? "" : "asura-avatar-float"}`}
          role="img"
          aria-label={`${appearance.name} avatar showing ${emo.label}`}
        >
          <defs>
            <radialGradient id={gradId} cx="42%" cy="32%" r="68%">
              <stop offset="0%" stopColor={auraColor2} stopOpacity="0.95" />
              <stop offset="45%" stopColor={appearance.primaryHex} stopOpacity="0.88" />
              <stop offset="100%" stopColor="#05070e" stopOpacity="0.98" />
            </radialGradient>
          </defs>

          {/* Outer rotating holographic rings (accelerate while thinking) */}
          <g className={effectiveEmotion === "thinking" ? "asura-sigil-cw" : "asura-sigil-cw"} style={{ transformOrigin: "100px 100px", animationDuration: effectiveEmotion === "thinking" ? "6s" : "24s" }}>
            <circle
              cx="100"
              cy="100"
              r="90"
              fill="none"
              stroke={auraColor}
              strokeOpacity={effectiveEmotion === "thinking" ? "0.7" : "0.28"}
              strokeWidth={effectiveEmotion === "thinking" ? "1.8" : "1.1"}
              strokeDasharray={isAngryOrOriginal ? "14 8 4 8" : "22 14"}
            />
          </g>
          <g className="asura-sigil-ccw" style={{ transformOrigin: "100px 100px", animationDuration: effectiveEmotion === "thinking" ? "4.5s" : "17s" }}>
            <circle
              cx="100"
              cy="100"
              r="78"
              fill="none"
              stroke={auraColor2}
              strokeOpacity={isSpeaking || effectiveEmotion === "thinking" ? "0.55" : "0.22"}
              strokeWidth="1"
              strokeDasharray="10 16"
            />
          </g>

          {/* Protective hexagonal shield barrier overlay */}
          {effectiveEmotion === "protective" && (
            <polygon
              points="100,14 174,56 174,144 100,186 26,144 26,56"
              fill={`${auraColor2}14`}
              stroke="#34d399"
              strokeWidth="2.2"
              className="asura-shield-pulse"
            />
          )}

          {/* Appearance-specific Back Silhouette & Accessories */}
          {appearance.id === "demon_original" && (
            <g>
              {/* Swept Obsidian & Crimson Horns */}
              <path d="M56 76 C36 52 38 28 54 18 C52 34 59 50 72 62 Z" fill="#180408" stroke={auraColor} strokeWidth="2" />
              <path d="M144 76 C164 52 162 28 146 18 C148 34 141 50 128 62 Z" fill="#180408" stroke={auraColor} strokeWidth="2" />
              <polygon points="100,18 118,46 82,46" fill="#2d060d" stroke="#fb923c" strokeWidth="1.5" />
            </g>
          )}

          {appearance.id === "dark_guardian" && (
            <g>
              {/* Armored Sentinel Crest & Shoulder Wings */}
              <path d="M40 122 L28 74 L56 60 L66 102 Z" fill="#1a0509" stroke={auraColor} strokeWidth="1.6" />
              <path d="M160 122 L172 74 L144 60 L134 102 Z" fill="#1a0509" stroke={auraColor} strokeWidth="1.6" />
              <path d="M84 36 L100 18 L116 36 L108 52 L92 52 Z" fill="#24070c" stroke="#f97316" strokeWidth="1.5" />
            </g>
          )}

          {appearance.id === "cybernetic_warrior" && (
            <g>
              {/* Tactical Ear Modules & HUD Brackets */}
              <rect x="34" y="82" width="14" height="36" rx="4" fill="#072225" stroke={auraColor} strokeWidth="1.8" />
              <rect x="152" y="82" width="14" height="36" rx="4" fill="#072225" stroke={auraColor} strokeWidth="1.8" />
              <path d="M56 46 L74 36 L126 36 L144 46" fill="none" stroke="#f59e0b" strokeWidth="2" />
              <path d="M48 148 L72 162 M152 148 L128 162" stroke={auraColor} strokeWidth="1.6" />
            </g>
          )}

          {appearance.id === "royal_cosmic" && (
            <g>
              {/* Astral Golden Crown & Orbital Tilt */}
              <path
                d="M66 56 L72 30 L88 46 L100 20 L112 46 L128 30 L134 56 Z"
                fill="#78350f"
                stroke="#fbbf24"
                strokeWidth="2"
              />
              <ellipse
                cx="100"
                cy="108"
                rx="82"
                ry="24"
                fill="none"
                stroke="#fbbf24"
                strokeOpacity="0.45"
                strokeWidth="1.4"
                transform="rotate(-14 100 108)"
              />
            </g>
          )}

          {appearance.id === "holographic_female" && (
            <g>
              {/* Flowing Luminous Hair Halo */}
              <path
                d="M44 128 C38 72 60 36 100 36 C140 36 162 72 156 128 C148 112 142 84 140 72 C128 54 72 54 60 72 C58 84 52 112 44 128 Z"
                fill={`${appearance.primaryHex}35`}
                stroke={appearance.primaryHex}
                strokeOpacity="0.65"
                strokeWidth="1.4"
              />
              <ellipse cx="100" cy="30" rx="34" ry="7" fill="none" stroke="#bae6fd" strokeWidth="1.6" />
            </g>
          )}

          {appearance.id === "mysterious_shadow" && (
            <g>
              {/* Abyssal Hood & Mist Arcs */}
              <path
                d="M36 146 C30 82 54 24 100 24 C146 24 170 82 164 146 C148 122 142 74 136 60 C122 44 78 44 64 60 C58 74 52 122 36 146 Z"
                fill="#0b091b"
                stroke={auraColor}
                strokeOpacity="0.6"
                strokeWidth="1.8"
              />
            </g>
          )}

          {appearance.id === "futuristic_neon" && (
            <g>
              {/* Angular Prism Backing */}
              <polygon
                points="100,20 168,62 152,148 100,178 48,148 32,62"
                fill="#111022"
                stroke={auraColor}
                strokeOpacity="0.7"
                strokeWidth="1.6"
              />
              <polygon
                points="100,28 158,66 144,142 100,168 56,142 42,66"
                fill="none"
                stroke="#c084fc"
                strokeOpacity="0.55"
                strokeWidth="1"
              />
            </g>
          )}

          {appearance.id === "loving_companion" && (
            <g>
              {/* Soft flowing ribbon aura */}
              <path
                d="M46 130 C38 78 60 36 100 36 C140 36 162 78 154 130 C142 118 142 82 136 66 C118 52 82 52 64 66 C58 82 58 118 46 130 Z"
                fill={`${auraColor}2e`}
                stroke={auraColor2}
                strokeOpacity="0.5"
                strokeWidth="1.2"
              />
            </g>
          )}

          {/* Primary Face / Core Head */}
          <circle
            cx="100"
            cy="102"
            r="52"
            fill={`url(#${gradId})`}
            stroke={auraColor}
            strokeWidth={isAngryOrOriginal ? "2.4" : "1.8"}
            strokeOpacity="0.88"
          />

          {/* Holographic scanlines on Holographic / Cyber / Neon */}
          {(appearance.id === "holographic_female" ||
            appearance.id === "cybernetic_warrior" ||
            appearance.id === "futuristic_neon") && (
            <g stroke="#e0f2fe" strokeOpacity="0.16" strokeWidth="1">
              <line x1="56" y1="84" x2="144" y2="84" />
              <line x1="52" y1="100" x2="148" y2="100" />
              <line x1="56" y1="116" x2="144" y2="116" />
              <line x1="66" y1="132" x2="134" y2="132" />
            </g>
          )}

          {/* Cheek Blush for Warm / Loving / Happy Emotions */}
          {face.showBlush && (
            <g opacity="0.48">
              <ellipse cx="70" cy="113" rx="9" ry="4.5" fill="#f472b6" />
              <ellipse cx="130" cy="113" rx="9" ry="4.5" fill="#f472b6" />
            </g>
          )}

          {/* Eyebrows */}
          <g fill="none" stroke={appearance.eyeHex} strokeWidth="2.8" strokeLinecap="round">
            <path d={face.browLeft} />
            <path d={face.browRight} />
          </g>

          {/* Expressive Eyes with Natural Blink */}
          <g className={face.eyeType === "arc_happy" || face.eyeType === "wink" ? "" : "asura-eye-blink"}>
            {face.eyeType === "arc_happy" && (
              <g fill="none" stroke={appearance.eyeHex} strokeWidth="3.8" strokeLinecap="round">
                <path d="M69 98 Q79 88 89 98" />
                <path d="M111 98 Q121 88 131 98" />
              </g>
            )}
            {face.eyeType === "wink" && (
              <g>
                <circle cx="79" cy="96" r="6.8" fill={appearance.eyeHex} />
                <circle cx="81" cy="94" r="2.2" fill="#ffffff" />
                <path d="M111 97 Q121 89 131 97" fill="none" stroke={appearance.eyeHex} strokeWidth="3.8" strokeLinecap="round" />
              </g>
            )}
            {face.eyeType === "wide" && (
              <g>
                <circle cx="79" cy="95" r="8.2" fill={appearance.eyeHex} />
                <circle cx="121" cy="95" r="8.2" fill={appearance.eyeHex} />
                <circle cx="81.5" cy="92.5" r="2.6" fill="#ffffff" />
                <circle cx="123.5" cy="92.5" r="2.6" fill="#ffffff" />
              </g>
            )}
            {face.eyeType === "sharp" && (
              <g fill={appearance.eyeHex}>
                <polygon points="68,92 91,99 88,103 70,98" />
                <polygon points="132,92 109,99 112,103 130,98" />
              </g>
            )}
            {face.eyeType === "visor" && (
              <g>
                <rect x="65" y="92" width="26" height="8" rx="3" fill={appearance.eyeHex} />
                <rect x="109" y="92" width="26" height="8" rx="3" fill={appearance.eyeHex} />
                <line x1="91" y1="96" x2="109" y2="96" stroke={auraColor} strokeWidth="2.2" />
              </g>
            )}
            {face.eyeType === "poised" && (
              <g>
                <ellipse cx="79" cy="97" rx="8" ry="5.5" fill={appearance.eyeHex} />
                <ellipse cx="121" cy="97" rx="8" ry="5.5" fill={appearance.eyeHex} />
                <circle cx="80" cy="96" r="1.8" fill="#0f172a" />
                <circle cx="122" cy="96" r="1.8" fill="#0f172a" />
              </g>
            )}
            {face.eyeType === "glance_up" && (
              <g>
                <ellipse cx="79" cy="96" rx="7.5" ry="6.5" fill="#e2e8f0" />
                <ellipse cx="121" cy="96" rx="7.5" ry="6.5" fill="#e2e8f0" />
                <circle cx="81" cy="92.5" r="3" fill="#0f172a" />
                <circle cx="123" cy="92.5" r="3" fill="#0f172a" />
              </g>
            )}
            {face.eyeType === "soft" && (
              <g>
                <ellipse cx="79" cy="99" rx="7.5" ry="5.2" fill={appearance.eyeHex} />
                <ellipse cx="121" cy="99" rx="7.5" ry="5.2" fill={appearance.eyeHex} />
                <circle cx="79" cy="97" r="1.9" fill="#ffffff" />
                <circle cx="121" cy="97" r="1.9" fill="#ffffff" />
              </g>
            )}
            {face.eyeType === "round" && (
              <g>
                <circle cx="79" cy="97" r="6.8" fill={appearance.eyeHex} />
                <circle cx="121" cy="97" r="6.8" fill={appearance.eyeHex} />
                <circle cx="81" cy="95" r="2.2" fill="#ffffff" />
                <circle cx="123" cy="95" r="2.2" fill="#ffffff" />
              </g>
            )}
          </g>

          {/* Subtle tear shimmer on sadness */}
          {face.showTears && (
            <circle cx="74" cy="110" r="2.8" fill="#93c5fd" opacity="0.85" className="asura-particle" />
          )}

          {/* Subtle heart motes on love */}
          {!isCompact && face.showHearts && (
            <g fill="#f472b6" opacity="0.85">
              <path d="M52 60 C52 56 58 56 58 60 C58 56 64 56 64 60 C64 65 58 69 58 69 C58 69 52 65 52 60 Z" className="asura-particle" />
              <path d="M138 56 C138 53 142 53 142 56 C142 53 146 53 146 56 C146 60 142 63 142 63 C142 63 138 60 138 56 Z" className="asura-particle" style={{ animationDelay: "1.3s" }} />
            </g>
          )}

          {/* Mouth (animates smoothly with actual speech playback!) */}
          <path
            d={face.mouthPath}
            fill={isSpeaking ? `${appearance.eyeHex}cc` : effectiveEmotion === "surprise" || effectiveEmotion === "excitement" ? `${appearance.eyeHex}88` : "none"}
            stroke={appearance.eyeHex}
            strokeWidth={isSpeaking ? "3" : "3.2"}
            strokeLinecap="round"
            className={isSpeaking ? "asura-mouth-talk" : ""}
          />
        </svg>

        {/* Live Audio Equalizer under avatar while speaking */}
        {!isCompact && isSpeaking && (
          <div className="absolute -bottom-1 z-20 flex items-end gap-1 h-4" aria-hidden="true">
            {[0, 0.14, 0.28, 0.1, 0.22, 0.08, 0.2].map((d, idx) => (
              <span
                key={idx}
                className="w-1 h-4 rounded-full asura-eq-bar"
                style={{ backgroundColor: auraColor, animationDelay: `${d}s` }}
              />
            ))}
          </div>
        )}
      </div>

      {/* Smooth Emotion Visualizer caption */}
      {showCaption && !isCompact && (
        <div className="flex flex-col items-center gap-1.5 text-center w-full max-w-[230px]">
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-xs">
            <span
              className="w-2 h-2 rounded-full transition-colors duration-500"
              style={{ backgroundColor: auraColor, boxShadow: `0 0 8px ${auraColor}` }}
              aria-hidden="true"
            />
            <span className={`font-semibold transition-colors duration-500 ${emo.textClass}`}>
              {lang === "hi" ? emo.labelHi : emo.label}
            </span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className="text-slate-300">
              {isSpeaking
                ? lang === "hi" ? "बोल रहा है" : "Speaking"
                : isListening
                  ? lang === "hi" ? "सुन रहा है" : "Listening"
                  : isThinking
                    ? lang === "hi" ? "सोच रहा है" : "Thinking"
                    : lang === "hi" ? "प्रतीक्षा (Idle)" : "Idle"}
            </span>
          </div>
          <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden" aria-hidden="true">
            <div
              className="h-full rounded-full transition-all duration-700"
              style={{
                width: isSpeaking ? "100%" : effectiveEmotion === "idle" ? "28%" : "72%",
                background: `linear-gradient(90deg, ${auraColor}, ${auraColor2})`,
              }}
            />
          </div>
          <span className="text-[10px] font-mono text-slate-400/90">
            {lang === "hi" ? "विज़ुअल भाव: सिम्युलेटेड" : "Visual expression: simulated"}
          </span>
        </div>
      )}
    </div>
  );
}
