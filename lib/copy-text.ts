/** Copies and says whether it worked. The clipboard may refuse, or be missing entirely (plain http in the local network). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
