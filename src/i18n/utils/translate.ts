import { compileTemplate } from "./template";
// In the main script, not a file of its own: every page needs all of it before it
// can be read, and fetched after the mount it left the menu, buttons and headings
// blank for a round trip (for good if it failed) and then pushed the page down.
import en from "../messages/namespaces/common/en.json";

const messages: Record<string, string> = en;

export const t = (key: string, props: { [key: string]: any } = {}) => {
  const translation = messages[key];
  if (!translation) return "";

  const render = compileTemplate(translation);
  return render(props);
};
