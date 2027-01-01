import {
  Calendar01Icon, Calendar03Icon, Clock01Icon, ComputerIcon, FingerPrintIcon, Globe02Icon, Location01Icon, LockPasswordIcon, MusicNote01Icon, PartyIcon,
  Rocket01Icon, RulerIcon, SunCloud01Icon, TranslateIcon,
} from "@hugeicons/core-free-icons"
import type { ReactNode } from "react"
import { StudioIcon, type StudioGlyph } from "@/components/haku/icon"
import { ButtonSkeleton, fainter, Loading, nameWidth, TextSkeleton, times } from "@/components/haku/loading"
import { PageHeader } from "@/components/haku/page-header"
import { ParentCrumb } from "@/components/haku/parent-crumb"
import { SettingsRow, SettingsSection } from "@/components/haku/settings-card"
import { Skeleton } from "@/components/ui/skeleton"
import { useSession } from "@/session/session"

const body = "grid max-w-2xl gap-6 px-4 pb-8 text-sm sm:px-6 lg:px-10"

type Row = [icon: StudioGlyph, label: string, options?: { note?: string; kind?: "choices" | "link" }]
/** Rows with their real names; only the values are on their way. A choice is as tall as its segments, and a picker sits in a wrapper that adds its line. */
const Rows = ({ title, rows }: { title: string; rows: Row[] }) => <SettingsSection title={title}>
  {rows.map(([icon, label, { note, kind } = {}]) => kind
    ? <SettingsRow key={label} icon={icon} label={label} note={note}>
      <TextSkeleton line={kind === "choices" ? "sm:hidden" : undefined} className={note && "w-10"} />{kind === "choices" && <Skeleton className="h-8.5 w-52 rounded-lg max-sm:hidden" />}
    </SettingsRow> : <div key={label}><SettingsRow icon={icon} label={label} note={note}><TextSkeleton /></SettingsRow></div>)}
</SettingsSection>

export const SettingsSkeleton = () => <><PageHeader title="Settings" /><div className={body}><SettingsSectionsSkeleton /></div></>

export function SettingsSectionsSkeleton() {
  return <Loading label="settings" className="grid gap-6">
    <Rows title="Location & time" rows={[[Location01Icon, "Location", { kind: "link" }], [Globe02Icon, "Time zone"]]} />
    <Rows title="Formats" rows={[
      [TranslateIcon, "Region"], [Clock01Icon, "Time format", { kind: "choices" }], [Calendar03Icon, "Week starts on"], [RulerIcon, "Units", { kind: "choices" }],
    ]} />
    <DefaultRows />
    <Rows title="Displays" rows={[[LockPasswordIcon, "Settings PIN", { note: "Asked before a display's settings open", kind: "link" }]]} />
    <Rows title="Extensions" rows={[[Rocket01Icon, "Install updates", { note: "3–5 AM, fixes only. Your own repositories notify you." }]]} />
  </Loading>
}

const DefaultRows = () => <Rows title="Defaults" rows={[
  [Calendar01Icon, "Calendars", { kind: "link" }], [SunCloud01Icon, "Weather"], [MusicNote01Icon, "Media player"],
]} />
export const DefaultsSkeleton = () => <Loading label="defaults"><DefaultRows /></Loading>

export function CalendarsSkeleton() {
  return <>
    <CalendarsHeader action={<ButtonSkeleton className="h-8 w-32 sm:h-7" />} />
    <div className={body}><CalendarListSkeleton /></div>
  </>
}

/** The Calendars page's title, with its Add calendar button. */
export function CalendarsHeader({ action }: { action?: ReactNode }) {
  return <header className="px-4 pt-4 pb-5 sm:px-6 lg:px-10 lg:pt-7 lg:pb-6">
    <ParentCrumb to="/settings" label="Settings" className="lg:hidden" />
    <div className="flex min-h-8 items-center gap-4 sm:max-w-[39rem] lg:max-w-[37rem]">
      <h1 className="me-auto text-2xl leading-8 font-normal">Calendars</h1>{action}
    </div>
    <p className="mt-1 text-sm text-haku-secondary">Set the default calendars for widgets.</p>
  </header>
}

export function CalendarListSkeleton() {
  return <Loading label="calendars" className="grid gap-6"><div className="grid gap-2">
    <h3 className="px-0.5 font-mono text-xs tracking-[0.1em] text-haku-tertiary uppercase">Your calendars</h3>
    <Card>{times(3, index => <div key={index} className="flex min-h-14 items-center gap-3 px-3.5 py-2" style={fainter(index, 3)}>
      <Skeleton className="size-3 rounded-full" /><div className="me-auto"><TextSkeleton className={nameWidth(index)} /><TextSkeleton line="text-xs" /></div><Skeleton className="h-4.5 w-7.5 rounded-full" />
    </div>)}</Card></div>
    <Rows title="Holidays" rows={[[PartyIcon, "Public holidays"]]} />
  </Loading>
}

const Card = ({ children }: { children: ReactNode }) => <div className="divide-y divide-haku-divider-subtle rounded-xl border border-haku-divider-subtle bg-card">{children}</div>

export function AccountSkeleton() {
  const { account } = useSession()
  return <>
    <PageHeader title="Account settings" description={`${account.username} · ${account.role === "owner" ? "Owner" : "Editor"}`} />
    <div className={body}>
      <SettingsSection title="Sign-in">
        <SettingsRow icon={LockPasswordIcon} label="Password"><ButtonSkeleton className="h-8 w-36 sm:h-7" /></SettingsRow>
        <SettingsRow icon={FingerPrintIcon} label="OpenID Connect"><TextSkeleton /></SettingsRow>
      </SettingsSection>
      <div className="grid gap-2">
        <div className="flex min-h-8 items-center px-0.5 sm:min-h-7"><h2 className="font-mono text-xs tracking-[0.1em] text-haku-tertiary uppercase">Browser sessions</h2></div>
        <SessionsSkeleton />
      </div>
    </div>
  </>
}

export function SessionsSkeleton() {
  return <Loading label="sessions"><Card>{times(2, index => <div key={index} className="flex items-center gap-3 px-3.5 py-2">
    <StudioIcon icon={ComputerIcon} size={18} strokeWidth={1.5} className="shrink-0 text-haku-secondary" />
    <div className="me-auto min-w-0"><TextSkeleton className="w-52" /><TextSkeleton line="mt-0.5 text-xs" /></div><ButtonSkeleton className="h-8 w-18 sm:h-7" />
  </div>)}</Card></Loading>
}
