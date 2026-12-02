/** Clients see crew by first name only. The full name is still stored. */
export const firstName = (n: string) => n.trim().split(/\s+/)[0] || n;
