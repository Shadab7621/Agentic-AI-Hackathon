export type Language = "English" | "Hindi" | "Hinglish";

const HINGLISH =
  /(?<![\p{L}\p{M}])(?:hai|hain|hoon|hun|kya|kaise|kyu|kyun|kyon|kitna|kitne|kitni|kab|kaun|kaunsi|konsa|mera|meri|mere|mujhe|main|mein|nahi|nahin|karo|kar|karna|karu|karun|kardo|sakta|sakti|sakte|paisa|paise|aur|yeh|ye|woh|wo|ko|ka|ki|ke|se|bata|batao|bhai|agar|toh|abhi|rok|bacha|bachega|bachenge|hoga|hogi|ho|jaye|jayega|raha|rahi|liye|chahiye|sab|bhool|jao|haan|kal)(?![\p{L}\p{M}])/giu;

/** The language of a message. Code decides this, because the AI sometimes mixes them up. */
export function languageOf(text: string): Language {
  const hindi = text.match(/[\u0900-\u0963]/gu)?.length ?? 0;
  const latin = text.match(/[a-z]/giu)?.length ?? 0;
  if (hindi > 0 && hindi * 2 >= latin) return "Hindi";
  const words = text.split(/\s+/u).length;
  const found = text.match(HINGLISH)?.length ?? 0;
  return found >= 2 || (found === 1 && words <= 4) ? "Hinglish" : "English";
}

/** Said to the AI beside its instructions. */
export const SPEAK: Record<Language, string> = {
  English: "Riya wrote this message in English. Answer in English only.",
  Hindi: "Riya wrote this message in Hindi letters. Answer in Hindi letters only, with the digits 0-9.",
  Hinglish: 'Riya wrote this message in Hinglish. Answer in Hindi words with English letters, like "Rent pause nahi ho sakta, yeh protected hai." Use only the letters a to z: write "nahi", never "नहीं".',
};
