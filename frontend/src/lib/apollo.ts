import { ApolloClient, ApolloLink, createHttpLink, from, InMemoryCache } from "@apollo/client";
import { onError } from "@apollo/client/link/error";
import { getMainDefinition } from "@apollo/client/utilities";
import { ME } from "@/graphql/account";

export const GRAPHQL_URL = import.meta.env.VITE_GRAPHQL_URL ?? "/graphql";

/** Sent with every API request; the server rejects requests without it (CSRF protection). */
export const CLIENT_HEADER = { "X-MyUta-Client": "web" } as const;

/** Optional header, checked by the server: see requestHeaders. */
export const USER_HEADER = "X-MyUta-User";

let pageAccount: () => string | undefined = () => undefined;

/**
 * Headers of every request a signed-in page makes. X-MyUta-User names the account the page
 * is showing. The server refuses the request (reason ACCOUNT_CHANGED) when the session cookie
 * belongs to another account by now, so a page left open in another tab cannot read or change
 * that account's data.
 */
export function requestHeaders(): Record<string, string> {
  const id = pageAccount();
  return id ? { ...CLIENT_HEADER, [USER_HEADER]: id } : { ...CLIENT_HEADER };
}

/** True when the server refused a request because another account is signed in by now. */
export const isAccountChanged = (
  errors: readonly { extensions?: Record<string, unknown> }[] | undefined,
) => !!errors?.some((e) => e.extensions?.reason === "ACCOUNT_CHANGED");

type Listener = () => void;

/**
 * Session events raised by the network layer. The UI reacts without reloading
 * the page, so open dialogs keep what the user typed.
 */
export const sessionEvents = {
  expired: new Set<Listener>(),
  unavailable: new Set<Listener>(),
  /** Another account is signed in on this browser by now. */
  switched: new Set<Listener>(),
  emit(kind: "expired" | "unavailable" | "switched") {
    this[kind].forEach((l) => l());
  },
  on(kind: "expired" | "unavailable" | "switched", l: Listener) {
    this[kind].add(l);
    return () => {
      this[kind].delete(l);
    };
  },
};

// Signing in or redeeming a link from an e-mail works whoever is signed in.
const SIGN_IN_OPERATIONS = new Set([
  "Login",
  "Register",
  "ResetPassword",
  "VerifyEmail",
  "RequestPasswordReset",
]);
// Operations where UNAUTHENTICATED is an expected answer, not an expired session.
const AUTH_OPERATIONS = new Set([...SIGN_IN_OPERATIONS, "Me"]);

const accountLink = new ApolloLink((operation, forward) => {
  if (!SIGN_IN_OPERATIONS.has(operation.operationName))
    operation.setContext((context: { headers?: Record<string, string> }) => ({
      // an account the caller names wins: see the repeated sign-out in AuthContext
      headers: { ...requestHeaders(), ...context.headers },
    }));
  return forward(operation);
});

const errorLink = onError(({ graphQLErrors, networkError, operation }) => {
  if (isAccountChanged(graphQLErrors)) {
    sessionEvents.emit("switched");
    return;
  }
  if (
    graphQLErrors?.some((e) => e.extensions?.code === "UNAUTHENTICATED") &&
    !AUTH_OPERATIONS.has(operation.operationName)
  ) {
    sessionEvents.emit("expired");
  }
  // Whatever started a change (form, button, sign-out) shows its own error, and so do
  // queries that say so in their context.
  if (operation.getContext().ownMessage) return;
  const definition = getMainDefinition(operation.query);
  if (definition.kind === "OperationDefinition" && definition.operation === "mutation") return;
  const status = (networkError as { statusCode?: number } | null)?.statusCode;
  const isMe = operation.operationName === "Me";
  if (
    status === 502 ||
    status === 503 ||
    status === 504 ||
    (status === 500 && isMe) ||
    (networkError && !status) ||
    graphQLErrors?.some(
      (e) =>
        e.extensions?.code === "SERVICE_UNAVAILABLE" ||
        (isMe && e.extensions?.code === "INTERNAL_SERVER_ERROR"),
    )
  ) {
    sessionEvents.emit("unavailable");
  }
});

const httpLink = createHttpLink({
  uri: GRAPHQL_URL,
  credentials: "include",
  headers: CLIENT_HEADER,
});

export function createApolloClient() {
  const client = new ApolloClient({
    link: from([errorLink, accountLink, httpLink]),
    cache: new InMemoryCache({
      typePolicies: {
        // Pages are cached per (filter, sort, limit, offset); no merging needed.
        Song: {
          fields: { reviews: { merge: false }, goals: { merge: false }, genres: { merge: false } },
        },
        Artist: { fields: { songs: { merge: false } } },
      },
    }),
    defaultOptions: {
      watchQuery: { fetchPolicy: "cache-and-network", nextFetchPolicy: "cache-first" },
    },
  });
  pageAccount = () => client.cache.readQuery({ query: ME })?.me?.id;
  return client;
}
