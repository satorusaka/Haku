import { createContext, useContext, type ReactNode } from "react"

export type Role = "owner" | "editor"
export type SessionAccount = { id: string; username: string; role: Role }

type SessionValue = { account: SessionAccount; signOut: () => void; signOutError?: string }

const SessionContext = createContext<SessionValue | null>(null)

/** The signed-in account from GET /api/v1/auth/state. */
export function SessionProvider({ value, children }: { value: SessionValue; children: ReactNode }) {
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession() {
  const value = useContext(SessionContext)
  if (!value) throw new Error("useSession must be used inside SessionProvider.")
  return value
}

export const useIsOwner = () => useSession().account.role === "owner"
/** True for a signed-in Owner; false for an Editor or outside a session (previews and fixtures without one). */
export const useSignedInOwner = () => useContext(SessionContext)?.account.role === "owner"

/** Two-letter initials for the avatar ("kai" → "KA"). */
export function initials(username: string) {
  const letters = username.replace(/[^\p{L}\p{N}]/gu, "")
  return (letters.slice(0, 2) || "?").toUpperCase()
}
