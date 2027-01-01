import { Check, Pencil, Plus, RotateCcw, Save, Trash2, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { Language } from "../types";
import {
  APPEARANCES,
  EMOTION_LIST,
  THEMES,
  VOICE_PRESETS,
  getAppearancePreset,
  getThemePreset,
  getVoicePreset,
} from "../lib/asuraPersonas";
import type {
  AppearanceId,
  AsuraEmotion,
  SavedPersonaProfile,
  ThemeId,
  VoicePersonaId,
} from "../lib/asuraPersonas";
import {
  getResolvedBrowserVoiceInfo,
  getTtsQuotaCooldownSec,
  listAvailableBrowserVoices,
  resetTtsQuotaCooldown,
} from "../lib/voiceProfile";
import type { SpeechResult } from "../lib/voiceProfile";
import { AsuraAvatarStage } from "./AsuraAvatarStage";

interface PersonaStudioProps {
  lang: Language;
  voiceLang: "hi-IN" | "en-IN";
  profiles: SavedPersonaProfile[];
  activeProfileId: string;
  voiceId: VoicePersonaId;
  appearanceId: AppearanceId;
  themeId: ThemeId;
  speechRate: number;
  speechPitch: number;
  speechVolume: number;
  isSpeaking: boolean;
  ttsConfigured: boolean | null;
  userEmotionCueOptIn: boolean;
  manualVoiceOverrides: Partial<Record<VoicePersonaId, string>>;
  voiceTestResults: Partial<Record<VoicePersonaId, SpeechResult>>;
  onSelectProfile: (profile: SavedPersonaProfile) => void;
  onChangeVoice: (id: VoicePersonaId) => void;
  onChangeManualVoice: (voiceId: VoicePersonaId, uri: string | null) => void;
  onChangeAppearance: (id: AppearanceId) => void;
  onChangeTheme: (id: ThemeId) => void;
  onChangeSpeechRate: (val: number) => void;
  onChangeSpeechPitch: (val: number) => void;
  onChangeSpeechVolume: (val: number) => void;
  onCreateProfile: (name: string) => void;
  onRenameProfile: (id: string, name: string) => void;
  onSaveCurrentToProfile: () => void;
  onDeleteProfile: (id: string) => void;
  onPreviewVoice: (voiceId: VoicePersonaId, opts?: { bypassCooldown?: boolean }) => void;
  onStopPreview: () => void;
  onToggleUserEmotionCue: (enabled: boolean) => void;
  emotionDetectionEnabled?: boolean;
  onToggleEmotionDetection?: (enabled: boolean) => void;
}

export function PersonaStudio({
  lang,
  voiceLang,
  profiles,
  activeProfileId,
  voiceId,
  appearanceId,
  themeId,
  speechRate,
  speechPitch,
  speechVolume,
  isSpeaking,
  ttsConfigured,
  userEmotionCueOptIn,
  manualVoiceOverrides,
  voiceTestResults,
  onSelectProfile,
  onChangeVoice,
  onChangeManualVoice,
  onChangeAppearance,
  onChangeTheme,
  onChangeSpeechRate,
  onChangeSpeechPitch,
  onChangeSpeechVolume,
  onCreateProfile,
  onRenameProfile,
  onSaveCurrentToProfile,
  onDeleteProfile,
  onPreviewVoice,
  onStopPreview,
  onToggleUserEmotionCue,
  emotionDetectionEnabled = true,
  onToggleEmotionDetection,
}: PersonaStudioProps) {
  const [previewEmotion, setPreviewEmotion] = useState<AsuraEmotion>("love");
  const [newProfileName, setNewProfileName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [studioStatus, setStudioStatus] = useState<string | null>(null);
  const [voiceCatalogTick, setVoiceCatalogTick] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const bump = () => setVoiceCatalogTick((n) => n + 1);
    window.speechSynthesis.addEventListener("voiceschanged", bump);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", bump);
  }, []);

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];
  const activeVoice = getVoicePreset(voiceId);
  const activeAppearance = getAppearancePreset(appearanceId);
  const activeTheme = getThemePreset(themeId);
  const cooldownSec = getTtsQuotaCooldownSec();
  void voiceCatalogTick;
  const availableOsVoices = listAvailableBrowserVoices();
  const resolvedBrowserVoice = getResolvedBrowserVoiceInfo(
    voiceId,
    voiceLang,
    manualVoiceOverrides[voiceId] ?? null
  );

  const handleCreate = () => {
    const clean = newProfileName.trim();
    if (!clean) return;
    onCreateProfile(clean);
    setNewProfileName("");
    setStudioStatus(
      lang === "hi"
        ? `नया प्रोफ़ाइल "${clean}" सहेजा गया।`
        : `Saved new profile "${clean}".`
    );
  };

  const handleSaveRename = (id: string) => {
    const clean = editingName.trim();
    if (clean) {
      onRenameProfile(id, clean);
      setStudioStatus(lang === "hi" ? "प्रोफ़ाइल का नाम बदला गया।" : "Profile renamed.");
    }
    setEditingId(null);
    setEditingName("");
  };

  return (
    <div className="space-y-5">
      {/* Top Preview + Saved Personal Profiles */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className={`lg:col-span-5 rounded-2xl border p-5 flex flex-col items-center justify-between gap-4 ${activeTheme.stageClass}`}>
          <div className="w-full text-center">
            <p className={`text-xs font-medium ${activeTheme.accentTextClass}`}>
              {lang === "hi" ? "लाइव अवतार व भाव पूर्वावलोकन" : "Live Avatar & Emotion Preview"}
            </p>
            <h3 className="text-lg font-semibold text-white mt-0.5">
              {lang === "hi" ? activeAppearance.nameHi : activeAppearance.name}
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              {lang === "hi" ? activeVoice.nameHi : activeVoice.name}
              {" · "}
              {lang === "hi" ? activeTheme.nameHi : activeTheme.name}
            </p>
          </div>

          <AsuraAvatarStage
            appearance={activeAppearance}
            emotion={previewEmotion}
            isSpeaking={isSpeaking}
            isThinking={previewEmotion === "thinking"}
            size="lg"
            lang={lang}
          />

          {/* 11-Emotion Preview Switcher */}
          <div className="w-full space-y-2">
            <p className="text-xs text-slate-300 text-center">
              {lang === "hi" ? "भाव (Emotion) जाँचने के लिए टैप करें:" : "Tap any emotion to preview expression:"}
            </p>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
              {EMOTION_LIST.filter((e) => e.id !== "idle").map((emo) => {
                const active = previewEmotion === emo.id;
                return (
                  <button
                    key={emo.id}
                    type="button"
                    onClick={() => setPreviewEmotion(emo.id)}
                    className={`min-h-[38px] px-2 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer truncate ${
                      active
                        ? "border-white/55 bg-white/15 text-white"
                        : "border-white/10 bg-black/25 text-slate-300 hover:border-white/25"
                    }`}
                  >
                    {lang === "hi" ? emo.labelHi.split(" ")[0] : emo.label.split(" ")[0]}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400 text-center leading-snug">
              {lang === "hi"
                ? "सामान्य गुस्सा (Anger) कभी भी सुरक्षा लॉक डाउन शुरू नहीं करता।"
                : "Ordinary Anger expression never triggers Self-Protection lockdown."}
            </p>
          </div>
        </section>

        {/* Right: Saved Personal Profiles + Voice Tuning */}
        <section className={`lg:col-span-7 rounded-2xl border p-5 flex flex-col gap-5 ${activeTheme.transcriptClass}`}>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-white">
                  {lang === "hi" ? "सहेजे गए व्यक्तिगत प्रोफ़ाइल" : "Saved Persona Profiles"}
                </h3>
                <p className="text-xs text-slate-400">
                  {lang === "hi"
                    ? "अपनी पसंदीदा आवाज़, अवतार और थीम जोड़कर नाम सहित सहेजें (केवल ब्राउज़र में संग्रहीत)।"
                    : "Save custom voice, appearance, and theme combinations locally in your browser."}
                </p>
              </div>
              {activeProfile && !activeProfile.isBuiltIn && (
                <button
                  type="button"
                  onClick={() => {
                    onSaveCurrentToProfile();
                    setStudioStatus(lang === "hi" ? "प्रोफ़ाइल अपडेट किया गया।" : "Updated active profile.");
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-white/15 bg-white/[0.06] text-xs font-semibold text-white hover:bg-white/12 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {lang === "hi" ? "बदलाव सहेजें" : "Save Changes"}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {profiles.map((prof) => {
                const isSelected = prof.id === activeProfileId;
                const isEditing = editingId === prof.id;
                return (
                  <div
                    key={prof.id}
                    className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 transition ${
                      isSelected
                        ? `${activeTheme.borderTint} bg-white/[0.09]`
                        : "border-white/10 bg-black/25 hover:border-white/25"
                    }`}
                  >
                    {isEditing ? (
                      <div className="flex items-center gap-1.5 flex-1">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          maxLength={48}
                          className="flex-1 min-h-[36px] rounded-lg border border-white/20 bg-black/50 px-2.5 text-xs text-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveRename(prof.id)}
                          aria-label="Save name"
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-200 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectProfile(prof)}
                        className="flex-1 text-left min-w-0 cursor-pointer min-h-[36px]"
                      >
                        <p className="text-xs font-semibold text-white truncate">{prof.name}</p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {getVoicePreset(prof.voiceId).geminiVoice} ·{" "}
                          {lang === "hi"
                            ? getAppearancePreset(prof.appearanceId).nameHi
                            : getAppearancePreset(prof.appearanceId).name}
                        </p>
                      </button>
                    )}

                    {!prof.isBuiltIn && !isEditing && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(prof.id);
                            setEditingName(prof.name);
                          }}
                          aria-label="Rename profile"
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProfile(prof.id)}
                          aria-label="Delete profile"
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-red-300 hover:bg-red-500/15 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newProfileName}
                onChange={(e) => setNewProfileName(e.target.value)}
                maxLength={48}
                placeholder={
                  lang === "hi" ? "नए प्रोफ़ाइल का नाम लिखें..." : "Name your new persona profile..."
                }
                className="flex-1 min-h-[42px] rounded-xl border border-white/15 bg-black/40 px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/40"
              />
              <button
                type="button"
                onClick={handleCreate}
                disabled={!newProfileName.trim()}
                className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 rounded-xl text-xs font-semibold transition cursor-pointer disabled:opacity-45 whitespace-nowrap ${activeTheme.primaryBtnClass}`}
              >
                <Plus className="w-4 h-4" />
                {lang === "hi" ? "प्रोफ़ाइल बनाएं" : "Create Profile"}
              </button>
            </div>
            {studioStatus && <p className="text-xs text-emerald-300">{studioStatus}</p>}
          </div>

          {/* Speaking Speed / Pitch / Volume Tuning */}
          <div className="pt-4 border-t border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-white">
                {lang === "hi" ? "बोलने की गति, पिच और वॉल्यूम" : "Voice Speed, Pitch & Volume"}
              </h4>
              <button
                type="button"
                onClick={() => {
                  onChangeSpeechRate(activeVoice.defaultRate);
                  onChangeSpeechPitch(activeVoice.defaultPitch);
                  onChangeSpeechVolume(activeVoice.defaultVolume);
                }}
                className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                {lang === "hi" ? "डिफ़ॉल्ट" : "Reset"}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <label className="space-y-1.5">
                <div className="flex justify-between text-slate-300">
                  <span>{lang === "hi" ? "गति (Speed)" : "Speed"}</span>
                  <span className="font-mono tabular-nums">{speechRate.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.55}
                  max={1.45}
                  step={0.02}
                  value={speechRate}
                  onChange={(e) => onChangeSpeechRate(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />
              </label>

              <label className="space-y-1.5">
                <div className="flex justify-between text-slate-300">
                  <span>{lang === "hi" ? "पिच (Pitch)" : "Pitch"}</span>
                  <span className="font-mono tabular-nums">{speechPitch.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={1.55}
                  step={0.02}
                  value={speechPitch}
                  onChange={(e) => onChangeSpeechPitch(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />
              </label>

              <label className="space-y-1.5">
                <div className="flex justify-between text-slate-300">
                  <span>{lang === "hi" ? "वॉल्यूम (Volume)" : "Volume"}</span>
                  <span className="font-mono tabular-nums">{Math.round(speechVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1.0}
                  step={0.05}
                  value={speechVolume}
                  onChange={(e) => onChangeSpeechVolume(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-400">
              <span>
                {lang === "hi" ? "उपलब्ध सिस्टम आवाज़:" : "Active OS voice fallback:"}{" "}
                <strong className="text-slate-200 font-mono">
                  {resolvedBrowserVoice.voice
                    ? `${resolvedBrowserVoice.voice.name} (${resolvedBrowserVoice.voice.lang})`
                    : lang === "hi"
                      ? "इस ब्राउज़र में कोई स्थानीय सिस्टम आवाज़ नहीं मिली"
                      : "No local OS voice exposed by this browser"}
                </strong>
              </span>
              {cooldownSec > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    resetTtsQuotaCooldown();
                    onPreviewVoice(voiceId, { bypassCooldown: true });
                  }}
                  className="text-amber-300 hover:text-amber-200 underline cursor-pointer"
                >
                  {lang === "hi" ? "Gemini TTS पुनः जांचें" : "Retry Gemini TTS"}
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              {ttsConfigured === false
                ? lang === "hi"
                  ? "Gemini TTS कुंजी सेट नहीं है — असली स्थानीय ब्राउज़र आवाज़ उपयोग की जा रही है।"
                  : "Gemini TTS key is not configured — using real local browser voices."
                : cooldownSec > 0
                  ? lang === "hi"
                    ? `Gemini TTS दैनिक कोटा सीमा (429) के कारण अभी स्थानीय ब्राउज़र आवाज़ सक्रिय है (${cooldownSec}s cooldown)।`
                    : `Gemini TTS daily quota limit (429) active — using real browser voice fallback (${cooldownSec}s cooldown).`
                  : lang === "hi"
                    ? "पिच और गति नियंत्रण ब्राउज़र TTS पर सीधे लागू होते हैं; Gemini TTS पर Web Audio बेस-शेपिंग लागू होती है।"
                    : "Speed/pitch controls apply directly on browser TTS; Gemini TTS uses voice metadata & Web Audio bass shaping."}
            </p>
          </div>

          {/* Owner Emotion Detection Toggle */}
          {onToggleEmotionDetection && (
            <div className="pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-white">
                  {lang === "hi"
                    ? "ऑटोमैटिक इमोशन डिटेक्शन (सहायक भाव)"
                    : "Automatic Emotion Switching"}
                </p>
                <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                  {lang === "hi"
                    ? "बंद करने पर ASURA शांत Idle भाव में रहेगा (सिवाय आत्म-सुरक्षा लॉक के)।"
                    : "When disabled, ASURA stays calmly in Idle expression (except defensive lock mode)."}
                </p>
              </div>
              <label className="inline-flex items-center gap-2 shrink-0 min-h-[44px] cursor-pointer text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={emotionDetectionEnabled}
                  onChange={(e) => onToggleEmotionDetection(e.target.checked)}
                  className="w-4 h-4 accent-cyan-400"
                />
                {emotionDetectionEnabled ? (lang === "hi" ? "चालू" : "On") : lang === "hi" ? "बंद" : "Off"}
              </label>
            </div>
          )}

          {/* Optional Uncertain User Emotion Privacy Toggle */}
          <div className="pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-white">
                {lang === "hi"
                  ? "वैकल्पिक टेक्स्ट-भाव अनुमान (केवल अनिश्चित संकेत)"
                  : "Optional Text Emotion Cue (Uncertain Only)"}
              </p>
              <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                {lang === "hi"
                  ? "ASURA कैमरा या माइक से असली मानवीय भावनाएँ नहीं पढ़ता। यह विकल्प केवल लिखित शब्दों से अनिश्चित अंदाज़ दिखाता है और कभी भी मालिक प्रमाणीकरण में उपयोग नहीं होता।"
                  : "ASURA does not sense real human emotions via camera or mic. This optional cue shows an uncertain text-based guess only and is never used for owner authentication."}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 shrink-0 min-h-[44px] cursor-pointer text-xs text-slate-200">
              <input
                type="checkbox"
                checked={userEmotionCueOptIn}
                onChange={(e) => onToggleUserEmotionCue(e.target.checked)}
                className="w-4 h-4 accent-cyan-400"
              />
              {userEmotionCueOptIn ? (lang === "hi" ? "चालू" : "On") : lang === "hi" ? "बंद" : "Off"}
            </label>
          </div>

          <p className="text-[11px] font-mono text-slate-400 bg-black/25 rounded-lg border border-white/[0.06] px-3 py-2 leading-snug">
            {lang === "hi"
              ? "सत्यापित बनाम सिम्युलेटेड: अवतार चेहरे, रंग और आभा सिम्युलेटेड विज़ुअल इफेक्ट हैं। वॉइस इमोशन सिंक केवल वहीं पिच/गति समायोजित करता है जहाँ चुना गया TTS इंजन इसकी अनुमति देता है।"
              : "Real vs simulated: Avatar expressions, lighting & auras are simulated visual effects. Voice sync adjusts numeric pitch/rate only where supported by the active TTS engine (no fake neural emotion claims)."}
          </p>
        </section>
      </div>

      {/* 8-Appearance Visual Gallery */}
      <section className={`rounded-2xl border p-5 space-y-4 ${activeTheme.transcriptClass}`}>
        <div>
          <h3 className="text-base font-semibold text-white">
            {lang === "hi" ? "ASURA रूप गैलरी (8 अवतार)" : "ASURA Appearance Gallery"}
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {lang === "hi"
              ? "हर रूप में अलग आकृति, आँखें, रोशनी, कण और एनीमेशन हैं।"
              : "Each appearance includes its own animated SVG silhouette, lighting, and aura."}
          </p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {APPEARANCES.map((item) => {
            const selected = item.id === appearanceId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeAppearance(item.id)}
                className={`rounded-xl border p-3 flex flex-col items-center text-center gap-2 transition cursor-pointer ${
                  selected
                    ? "border-white/60 bg-white/[0.11]"
                    : "border-white/10 bg-black/25 hover:border-white/30"
                }`}
              >
                <AsuraAvatarStage
                  appearance={item}
                  emotion={item.modeBinding === "original" ? "confidence" : "happiness"}
                  size="sm"
                  showCaption={false}
                  lang={lang}
                />
                <div className="min-w-0 w-full">
                  <p className="text-xs font-semibold text-white truncate">
                    {lang === "hi" ? item.nameHi : item.name}
                  </p>
                  <p className="text-[11px] text-slate-400 line-clamp-2 mt-0.5">
                    {lang === "hi" ? item.taglineHi : item.tagline}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 8-Voice Persona Selector + Preview */}
      <section className={`rounded-2xl border p-5 space-y-4 ${activeTheme.transcriptClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-white">
              {lang === "hi" ? "आवाज़ व्यक्तित्व (8 वास्तविक वॉइस प्रोफ़ाइल)" : "Voice Persona Selector"}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {lang === "hi"
                ? `इस ब्राउज़र में ${availableOsVoices.length} वास्तविक OS आवाज़ें मिलीं। हर प्रोफ़ाइल के लिए Auto मैच या अपनी चुनी OS आवाज़ सेट करें।`
                : `${availableOsVoices.length} real OS voice(s) exposed by this browser. Use Auto distinct matching or assign any installed voice per profile.`}
            </p>
          </div>
          {isSpeaking && (
            <button
              type="button"
              onClick={onStopPreview}
              className="min-h-[38px] px-3 rounded-lg border border-red-400/50 bg-red-600/20 text-xs font-semibold text-red-100 cursor-pointer"
            >
              {lang === "hi" ? "पूर्वावलोकन रोकें" : "Stop Preview"}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {VOICE_PRESETS.map((v) => {
            const selected = v.id === voiceId;
            const overrideUri = manualVoiceOverrides[v.id] ?? "";
            const info = getResolvedBrowserVoiceInfo(v.id, voiceLang, overrideUri || null);
            const testRes = voiceTestResults[v.id];
            return (
              <div
                key={v.id}
                className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition ${
                  selected
                    ? `${activeTheme.borderTint} bg-white/[0.10]`
                    : "border-white/10 bg-black/25 hover:border-white/25"
                }`}
              >
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => onChangeVoice(v.id)}
                    className="w-full text-left space-y-1 cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-white leading-snug">
                      {lang === "hi" ? v.nameHi : v.name}
                    </p>
                    <p className="text-[11px] font-mono text-slate-300">
                      Gemini {v.geminiVoice} · {v.gender}
                    </p>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      {lang === "hi" ? v.toneHintHi : v.toneHint}
                    </p>
                  </button>

                  <div className="space-y-1">
                    <p className="text-[10px] font-mono text-slate-300/90 truncate">
                      OS: {info.voice ? `${info.voice.name} (${info.voice.lang})` : "none detected"}
                    </p>
                    <select
                      aria-label={`${v.name} OS voice override`}
                      value={overrideUri}
                      onChange={(e) => onChangeManualVoice(v.id, e.target.value || null)}
                      className="w-full min-h-[34px] rounded-lg border border-white/15 bg-black/50 px-2 text-[10px] text-slate-200 focus:outline-none"
                    >
                      <option value="">
                        {lang === "hi" ? "Auto (सर्वोत्तम अलग आवाज़)" : "Auto (best distinct match)"}
                      </option>
                      {availableOsVoices.map((ov) => (
                        <option key={ov.voiceURI} value={ov.voiceURI}>
                          {ov.name} ({ov.lang})
                        </option>
                      ))}
                    </select>
                  </div>

                  {testRes && (
                    <p
                      className={`text-[10px] font-mono leading-snug ${
                        testRes.started
                          ? testRes.rateLimited
                            ? "text-amber-300"
                            : "text-emerald-300"
                          : "text-red-300"
                      }`}
                    >
                      {testRes.started
                        ? testRes.rateLimited
                          ? `429 fallback · ${testRes.resolvedVoiceName || "browser default"}`
                          : `Played · ${testRes.resolvedVoiceName || testRes.engine}`
                        : `Unavailable/Blocked · ${testRes.errorCode || "error"}`}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
                  <span className="text-[10px] text-slate-400 truncate">
                    {!info.voice
                      ? lang === "hi" ? "ब्राउज़र आवाज़ नहीं" : "No local voice"
                      : info.usedManualOverride
                        ? lang === "hi" ? "कस्टम चयनित" : "Manual override"
                        : info.exactGenderMatch && info.matchedDistinct
                          ? lang === "hi" ? "अलग आवाज़ मैच" : "Distinct match"
                          : info.exactGenderMatch
                            ? lang === "hi" ? "मैच उपलब्ध" : "Gender matched"
                            : lang === "hi" ? "पिच-ट्यून फ़ॉलबैक" : "Pitch-tuned fallback"}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isSpeaking && selected && (
                      <button
                        type="button"
                        onClick={onStopPreview}
                        aria-label={lang === "hi" ? "आवाज़ रोकें" : "Stop speaking"}
                        className="min-h-[36px] inline-flex items-center px-2 rounded-lg border border-red-400/50 bg-red-600/20 text-[11px] font-semibold text-red-100 hover:bg-red-600/35 cursor-pointer"
                      >
                        {lang === "hi" ? "रोकें" : "Stop"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onPreviewVoice(v.id)}
                      className="min-h-[36px] inline-flex items-center gap-1 px-2.5 rounded-lg border border-white/15 bg-white/[0.06] text-[11px] font-semibold text-white hover:bg-white/15 cursor-pointer shrink-0"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      {lang === "hi" ? "जांचें" : "Test Voice"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-[11px] text-slate-400 leading-relaxed pt-1 border-t border-white/[0.08]">
          {lang === "hi"
            ? "स्थिति स्पष्टता: प्रत्येक प्रोफ़ाइल अलग Gemini प्रीबिल्ट वॉइस मॉडल से जुड़ी है। यदि Gemini TTS 429 कोटा सीमा दे, तो असली ब्राउज़र/OS आवाज़ तुरंत फ़ॉलबैक बनती है। बैकग्राउंड वेक-वर्ड केवल नेटिव Android फॉरग्राउंड सर्विस + ऑन-डिवाइस मॉडल के साथ उपलब्ध होगा — बिना रोक-टोक ऑलवेज़-ऑन लिसनिंग का दावा नहीं किया जाता।"
            : "Status honesty: Each profile maps to a distinct Gemini prebuilt voice model. When Gemini TTS returns HTTP 429 RATE_LIMITED, real local browser/OS voices act as fallback. Background wake-word listening requires the native Android foreground service with a visible notification and on-device model — unrestricted always-on listening is not claimed."}
        </p>
      </section>

      {/* 8-Theme Selector */}
      <section className={`rounded-2xl border p-5 space-y-4 ${activeTheme.transcriptClass}`}>
        <div>
          <h3 className="text-base font-semibold text-white">
            {lang === "hi" ? "विज़ुअल थीम चयन" : "Visual Themes"}
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {lang === "hi"
              ? "किसी भी अवतार और आवाज़ के साथ अपनी पसंदीदा थीम जोड़ें।"
              : "Pair any appearance and voice with your preferred surface and lighting palette."}
          </p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {THEMES.map((t) => {
            const selected = t.id === themeId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeTheme(t.id)}
                className={`min-h-[56px] rounded-xl border p-3 flex items-center gap-3 text-left transition cursor-pointer ${
                  selected
                    ? "border-white/60 bg-white/[0.11]"
                    : "border-white/10 bg-black/25 hover:border-white/30"
                }`}
              >
                <span
                  className="w-8 h-8 rounded-lg shrink-0 border border-white/15"
                  style={{
                    background: `linear-gradient(135deg, ${t.swatchA}, ${t.swatchB})`,
                  }}
                />
                <span className="text-xs font-semibold text-white leading-tight truncate">
                  {lang === "hi" ? t.nameHi : t.name}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
