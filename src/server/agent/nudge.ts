
const texts = {
  hinglish: 'Sir, aapko kaisa app ya software chahiye? Apni requirement thoda bata dijiye: business kya hai, aur kya kya chahiye. Samajh kar main aapko sahi option suggest aur guide karunga 🙏',
  english: 'Sir, what kind of app or software do you need? Please tell me a little about your requirement: your business and what you expect. Then I can suggest and guide you properly 🙏',
  bengali: 'স্যার, আপনার কী ধরনের app বা software দরকার? আপনার ব্যবসা আর কী কী চাইছেন একটু বলুন। বুঝে নিয়ে আমি সঠিক option suggest আর guide করব 🙏',
};

// The language of the second welcome message they got.
export const nudgeText = (welcome: string) => texts[/[ঀ-৿]/.test(welcome) ? 'bengali' : /which city are you in/i.test(welcome) ? 'english' : 'hinglish'];


// Two minutes after the two welcome messages with no answer, one short question about their need.
export async function nudgeSilent() {
  // Generic chasing is disabled, including paid inference.
  return;
}
