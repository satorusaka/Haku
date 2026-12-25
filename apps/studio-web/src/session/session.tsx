import { createContext, useContext, type ReactNode } from "react"

export type Role = "owner" | "editor"
export type SessionAccount = { id: string; username: string; role: Role }

const rememberedKey = "haku.studio.account"

/** Who was signed in here last, so Studio can open with their top bar and sidebar while the server says whether they still are. */
export function rememberedAccount(): SessionAccount | null {
  try {
    const { id, username, role } = JSON.parse(localStorage.getItem(rememberedKey) ?? "null") ?? {}
    return typeof id === "string" && typeof username === "string" && (role === "owner" || role === "editor") ? { id, username, role } : null
  } catch { return null }
}

export function rememberAccount(account: SessionAccount | null | undefined) {
  try {
    if (account) localStorage.setItem(rememberedKey, JSON.stringify({ id: account.id, username: account.username, role: account.role }))
    else localStorage.removeItem(rememberedKey)
  } catch { /* Private browsing: Studio opens on an empty page instead. */ }
}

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
