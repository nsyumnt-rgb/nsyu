/**
 * After the user presses Log out we send them to the home page (nsyu.in),
 * not the login page. The route guards see the cleared session first, so
 * they ask here where to go: home right after a logout, login otherwise.
 */
let loggedOutAt = 0;

export function markLoggedOut() {
  loggedOutAt = Date.now();
}

export function signInPathOrHome(loginPath: string): string {
  return Date.now() - loggedOutAt < 5000 ? "/" : loginPath;
}
