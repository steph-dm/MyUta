import {
  ApolloClient,
  ApolloLink,
  createHttpLink,
  from,
  InMemoryCache,
  type Operation,
} from "@apollo/client";
import { onError } from "@apollo/client/link/error";
import { getMainDefinition } from "@apollo/client/utilities";
import { ME } from "@/graphql/account";
import { loadFailed, loadSucceeded } from "./loadError";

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
  /** Another account is signed in on this browser by now. */
  switched: new Set<Listener>(),
  emit(kind: "expired" | "switched") {
    this[kind].forEach((l) => l());
  },
  on(kind: "expired" | "switched", l: Listener) {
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

/** Context of a query whose failure is shown right where it was asked. */
export const OWN_MESSAGE = { ownMessage: true };

const isMutation = ({ query }: Operation) => {
  const definition = getMainDefinition(query);
  return definition.kind === "OperationDefinition" && definition.operation === "mutation";
};
const loadKey = ({ operationName, variables }: Operation) =>
  operationName + JSON.stringify(variables);

let justChanged = false;

/**
 * Call when the server has confirmed a change. Loads started before the browser does anything
 * else are the refreshes that belong to it (refetchQueries runs in the same turn).
 */
export function noteChange() {
  justChanged = true;
  window.setTimeout(() => {
    justChanged = false;
  });
}

const resultLink = new ApolloLink((operation, forward) => {
  const mutation = isMutation(operation);
  operation.setContext({ afterChange: justChanged });
  return forward(operation).map((result) => {
    if (result.errors?.length) return result;
    if (!mutation) loadSucceeded(loadKey(operation));
    else if (!SIGN_IN_OPERATIONS.has(operation.operationName)) noteChange();
    return result;
  });
});

const errorLink = onError(({ graphQLErrors, operation }) => {
  if (isAccountChanged(graphQLErrors)) {
    sessionEvents.emit("switched");
    return;
  }
  if (
    graphQLErrors?.some((e) => e.extensions?.code === "UNAUTHENTICATED") &&
    !AUTH_OPERATIONS.has(operation.operationName)
  ) {
    sessionEvents.emit("expired"); // the page asks to sign in again
    return;
  }
  // Whatever started a change (form, button, sign-out) shows its own error, and so do
  // queries that say so in their context. All other failures are told, whatever the status.
  const { ownMessage, afterChange } = operation.getContext();
  if (ownMessage || isMutation(operation)) return;
  loadFailed({ key: loadKey(operation), operation: operation.operationName, afterChange });
});

const httpLink = createHttpLink({
  uri: GRAPHQL_URL,
  credentials: "include",
  headers: CLIENT_HEADER,
});

export function createApolloClient() {
  const client = new ApolloClient({
    link: from([resultLink, errorLink, accountLink, httpLink]),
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
