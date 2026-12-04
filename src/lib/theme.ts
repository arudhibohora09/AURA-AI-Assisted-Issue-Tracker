export const BRAND_NAME = 'aura';
export const BRAND_TAGLINE = 'progress you can feel.';
/** Where "Book a demo" and "Contact us" on the public landing page send mail. Replace with your real address. */
export const CONTACT_EMAIL = 'hello@example.com';
/** Optional details for the Contact page. Leave a value empty and that line is simply not shown. */
export const CONTACT_PHONE = '';
export const CONTACT_ADDRESS = '';
export const CONTACT_HOURS = '';
export const CONTACT_RESPONSE_TIME = '';

// aura brand palette (brand guidelines v1.0).
export const AURA_COLORS = {
  indigo: '#5B4BFF', // ring, buttons, links
  ink: '#15132B', // wordmark, text
  mist: '#E3E1F5', // ring track, borders
  mint: '#3DDC97', // sparkle, success
  paper: '#F6F6FB', // light backgrounds
  indigoLight: '#9D93FF', // ring on dark
};

export const COLORS = {
  primary: AURA_COLORS.indigo,
  primaryDark: '#4A3BE0', // not in the guidelines: a slightly deeper indigo for hover and pressed states
  ink: AURA_COLORS.ink,
  cream: AURA_COLORS.paper,
  border: AURA_COLORS.mist,
  mint: AURA_COLORS.mint, // highlights and success: fills, dots, borders, badges
  mintTint: '#E3F9EF', // soft mint background (not in the guidelines: Mint at about 15%)
  mintText: '#12805A', // readable green for text on light backgrounds (not in the guidelines: Mint on white is too pale to read)
  danger: '#C0392B',
  dangerBg: '#FDECEA',
};

// The Business/Client portal uses the same aura palette as the staff app.
export const CLIENT_COLORS = {
  primary: AURA_COLORS.indigo,
  primaryDark: '#4A3BE0',
  ink: AURA_COLORS.ink,
  bg: AURA_COLORS.paper,
  border: AURA_COLORS.mist,
  muted: '#6B6890', // secondary text: Ink softened (not in the guidelines)
};

export const FONT_HEADING = "'Unbounded', system-ui, sans-serif";
export const FONT_BODY = "'Inter', system-ui, sans-serif";
