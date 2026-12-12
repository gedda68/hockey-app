// Built-in stickers: big emoji-style reactions. A message stores only the sticker's id, so the list can grow.
export const STICKERS: { id: string; glyph: string; label: string }[] = [
  { id: "goal", glyph: "🥅⚽", label: "Goal!" },
  { id: "hockey", glyph: "🏑", label: "Hockey" },
  { id: "trophy", glyph: "🏆", label: "Champions" },
  { id: "fire", glyph: "🔥", label: "On fire" },
  { id: "clap", glyph: "👏", label: "Well played" },
  { id: "strong", glyph: "💪", label: "Strong" },
  { id: "star", glyph: "⭐", label: "Star" },
  { id: "party", glyph: "🎉", label: "Celebrate" },
  { id: "rain", glyph: "🌧️", label: "Wet one" },
  { id: "sun", glyph: "☀️", label: "Great day" },
  { id: "bus", glyph: "🚌", label: "On the way" },
  { id: "thanks", glyph: "🙏", label: "Thank you" },
  { id: "love", glyph: "❤️", label: "Love it" },
  { id: "laugh", glyph: "😂", label: "Ha!" },
  { id: "cold", glyph: "🥶", label: "Freezing" },
  { id: "tired", glyph: "😴", label: "Big sleep" },
];
export const stickerById = (id: string | undefined) => STICKERS.find((s) => s.id === id) ?? null;

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "👏", "🔥", "🎉"] as const;

/** Emoji offered in the picker (a compact, sport-friendly set). */
export const EMOJI_SET = [
  "😀","😃","😄","😁","😆","😅","😂","🙂","😉","😊","😍","🥰","😘","😎","🤩","🥳","😜","🤗","🤔","😬","😴","🥶","🥵","😭","😤","😡","🤕",
  "👍","👎","👏","🙌","🙏","💪","🤝","✌️","🤞","👋","👀","💯","🔥","⭐","✨","🎉","🎊","❤️","💙","💚","💛","🧡","💜","🖤",
  "🏑","🥅","⚽","🏆","🥇","🥈","🥉","🏅","🎯","⏱️","📣","📅","📍","🚗","🚌","🌧️","☀️","🌤️","⛈️","🥤","🍕","🍎","🍌","💧",
] as const;

export const MAX_MESSAGE_CHARS = 2000;
export const MAX_REACTION_EMOJI = 8;
