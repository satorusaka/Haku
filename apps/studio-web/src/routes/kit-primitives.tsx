import type { ReactNode } from "react"
import { toast } from "sonner"
import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  Copy01Icon,
  Delete02Icon,
  Edit02Icon,
  Hold04Icon,
  InformationCircleIcon,
  Cursor01Icon,
  MoreVerticalIcon,
  QrCodeIcon,
  Search01Icon,
} from "@hugeicons/core-free-icons"

import { Icon } from "@/components/icon"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Kbd } from "@/components/ui/kbd"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { SecretInput } from "@/components/ui/secret-input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { Toggle } from "@/components/ui/toggle"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

export function KitSection({ id, title, description, children }: { id?: string; title: string; description?: string; children: ReactNode }) {
  return (
    <section id={id} className="border-t border-border-default py-10 first:border-t-0 first:pt-0">
      <h2 className="font-mono text-studio-label text-text-tertiary uppercase">{title}</h2>
      {description ? <p className="mt-1 max-w-prose text-text-secondary">{description}</p> : null}
      <div className="mt-6">{children}</div>
    </section>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-[9rem_1fr] sm:gap-6">
      <span className="pt-2 font-mono text-studio-label text-text-tertiary uppercase">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-3">{children}</div>
    </div>
  )
}

const spaces = [
  { value: "all", label: "All Spaces" },
  { value: "home", label: "Home" },
  { value: "kitchen", label: "Kitchen" },
  { value: "studio-flat", label: "Studio flat" },
]

const resources = ["Kitchen ceiling", "Kitchen pendant", "Hallway strip", "Bedroom lamp", "Office desk lamp"]

const displays = [
  { name: "Kitchen panel", meta: "800 × 480 · Landscape", space: "Kitchen", published: "Published", tone: "success" as const },
  { name: "Hallway clock", meta: "480 × 800 · Portrait", space: "Home", published: "Published", tone: "success" as const },
  { name: "Desk clock", meta: "800 × 480 · Landscape", space: "Studio flat", published: "Draft", tone: "accent" as const },
]

export function KitPrimitives() {
  return (
    <>
      <KitSection title="Inputs" description="Studio / Input, Secret input, Textarea, Select and Combobox, with a visible label on every field.">
        <div className="grid max-w-3xl gap-6">
          <Row label="Input">
            <Field className="w-72">
              <FieldLabel htmlFor="kit-name">Display name</FieldLabel>
              <Input id="kit-name" placeholder="Kitchen panel" />
              <FieldDescription>Shown in Studio. Renaming never changes the launch address.</FieldDescription>
            </Field>
            <Field className="w-72" data-invalid>
              <FieldLabel htmlFor="kit-name-error">Display name</FieldLabel>
              <Input id="kit-name-error" defaultValue="Kitchen panel" aria-invalid />
              <FieldError>A display called Kitchen panel already exists in Kitchen. Choose another name.</FieldError>
            </Field>
          </Row>
          <Row label="Search">
            <InputGroup className="w-72">
              <InputGroupAddon>
                <Icon icon={Search01Icon} />
              </InputGroupAddon>
              <InputGroupInput aria-label="Search displays" placeholder="Search displays" />
              <InputGroupAddon align="inline-end">
                <Kbd>⌘K</Kbd>
              </InputGroupAddon>
            </InputGroup>
            <Input className="w-72" aria-label="Disabled field" placeholder="Search displays" disabled />
          </Row>
          <Row label="Secret">
            <Field className="w-72">
              <FieldLabel htmlFor="kit-token">Access token</FieldLabel>
              <SecretInput id="kit-token" autoComplete="new-password" secretName="access token" placeholder="Paste a long-lived token" />
            </Field>
          </Row>
          <Row label="Textarea">
            <Field className="w-72">
              <FieldLabel htmlFor="kit-notes">Notes</FieldLabel>
              <Textarea id="kit-notes" placeholder="Where the display is mounted" />
            </Field>
          </Row>
          <Row label="Select">
            <Field className="w-72">
              <FieldLabel htmlFor="kit-space">Space</FieldLabel>
              <Select items={spaces} defaultValue="all">
                <SelectTrigger id="kit-space" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {spaces.map(space => (
                    <SelectItem key={space.value} value={space.value}>
                      {space.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </Row>
          <Row label="Combobox">
            <Field className="w-72">
              <FieldLabel htmlFor="kit-resource">Light</FieldLabel>
              <Combobox items={resources}>
                <ComboboxInput id="kit-resource" placeholder="Search shared lights" showClear />
                <ComboboxContent>
                  <ComboboxEmpty>No shared lights match.</ComboboxEmpty>
                  <ComboboxList>
                    {(item: string) => (
                      <ComboboxItem key={item} value={item}>
                        {item}
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
            </Field>
          </Row>
        </div>
      </KitSection>

      <KitSection title="Choices" description="Checkbox (off, on, mixed, disabled), Radio group and Switch.">
        <div className="grid max-w-3xl gap-6">
          <Row label="Checkbox">
            <Label>
              <Checkbox /> Off
            </Label>
            <Label>
              <Checkbox defaultChecked /> On
            </Label>
            <Label>
              <Checkbox indeterminate /> Mixed
            </Label>
            <Label>
              <Checkbox disabled /> Disabled
            </Label>
            <Label>
              <Checkbox disabled defaultChecked /> Disabled on
            </Label>
          </Row>
          <Row label="Radio">
            <RadioGroup defaultValue="landscape" className="flex gap-4" aria-label="Orientation">
              <Label>
                <RadioGroupItem value="landscape" /> Landscape
              </Label>
              <Label>
                <RadioGroupItem value="portrait" /> Portrait
              </Label>
              <Label>
                <RadioGroupItem value="both" disabled /> Both
              </Label>
            </RadioGroup>
          </Row>
          <Row label="Switch">
            <Label>
              <Switch /> Allow device control
            </Label>
            <Label>
              <Switch defaultChecked /> Allow device control
            </Label>
            <Label>
              <Switch disabled /> Disabled
            </Label>
            <Label>
              <Switch disabled defaultChecked /> Disabled on
            </Label>
          </Row>
        </div>
      </KitSection>

      <KitSection title="Tabs and toggles" description="Underline tabs on a 1 px rule, the segmented control, and floating-toolbar toggles.">
        <div className="grid max-w-3xl gap-8">
          <Tabs defaultValue="overview">
            <TabsList>
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="controls">Controls</TabsTrigger>
              <TabsTrigger value="pages">Pages</TabsTrigger>
              <TabsTrigger value="diagnostics" disabled>
                Diagnostics
              </TabsTrigger>
            </TabsList>
            <TabsContent value="overview" className="text-text-secondary">
              Status and pairing for Kitchen panel.
            </TabsContent>
            <TabsContent value="controls" className="text-text-secondary">
              Published controls and their state.
            </TabsContent>
            <TabsContent value="pages" className="text-text-secondary">
              Pages in publication order.
            </TabsContent>
          </Tabs>
          <Row label="Segmented">
            <ToggleGroup variant="outline" spacing={0} defaultValue={["landscape"]} aria-label="Canvas orientation">
              <ToggleGroupItem value="landscape">Landscape</ToggleGroupItem>
              <ToggleGroupItem value="portrait">Portrait</ToggleGroupItem>
            </ToggleGroup>
          </Row>
          <Row label="Toggle">
            <ToggleGroup defaultValue={["select"]} aria-label="Canvas tool">
              <ToggleGroupItem value="select" aria-label="Select">
                <Icon icon={Cursor01Icon} />
              </ToggleGroupItem>
              <ToggleGroupItem value="hand" aria-label="Hand">
                <Icon icon={Hold04Icon} />
              </ToggleGroupItem>
            </ToggleGroup>
            <Toggle aria-label="Show grid" defaultPressed>
              Grid
            </Toggle>
            <Toggle aria-label="Show grid" disabled>
              Grid
            </Toggle>
          </Row>
        </div>
      </KitSection>

      <KitSection id="kit-overlays" title="Overlays" description="Dialog, named destructive confirmation, Sheet, Bottom sheet, Popover, Tooltip and menus. Esc closes each one and returns focus to its trigger.">
        <div className="flex flex-wrap gap-3">
          <Dialog>
            <DialogTrigger render={<Button variant="secondary" />}>New display</DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>New display</DialogTitle>
                <DialogDescription>Name the screen. You can pair a browser next.</DialogDescription>
              </DialogHeader>
              <Field>
                <FieldLabel htmlFor="kit-dialog-name">Display name</FieldLabel>
                <Input id="kit-dialog-name" defaultValue="Desk clock" />
                <FieldDescription>Shown in Studio. Renaming never changes the launch address.</FieldDescription>
              </Field>
              <DialogFooter>
                <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
                <DialogClose render={<Button />}>Create display</DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <AlertDialog>
            <AlertDialogTrigger render={<Button variant="danger" />}>
              <Icon icon={Delete02Icon} />
              Revoke pairing
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Revoke Kitchen panel’s pairing?</AlertDialogTitle>
                <AlertDialogDescription>
                  The paired browser stops showing Kitchen panel straight away. Pair it again with a new link.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Keep pairing</AlertDialogCancel>
                <AlertDialogAction variant="danger">Revoke pairing</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          <Sheet>
            <SheetTrigger render={<Button variant="secondary" />}>Edit binding</SheetTrigger>
            <SheetContent>
              <SheetHeader>
                <SheetTitle>Kitchen light</SheetTitle>
                <SheetDescription>Choose the light this widget controls.</SheetDescription>
              </SheetHeader>
              <SheetFooter>
                <SheetClose render={<Button variant="secondary" />}>Cancel</SheetClose>
                <SheetClose render={<Button />}>Save binding</SheetClose>
              </SheetFooter>
            </SheetContent>
          </Sheet>

          <Drawer>
            <DrawerTrigger render={<Button variant="secondary" />}>Pair on phone</DrawerTrigger>
            <DrawerContent>
              <DrawerHeader>
                <DrawerTitle>Pair Desk clock</DrawerTitle>
                <DrawerDescription>Open this link on the display’s browser, or scan the code with it.</DrawerDescription>
              </DrawerHeader>
              <DrawerFooter>
                <Button>Share link</Button>
                <DrawerClose render={<Button variant="secondary" />}>Done</DrawerClose>
              </DrawerFooter>
            </DrawerContent>
          </Drawer>

          <Popover>
            <PopoverTrigger render={<Button variant="secondary" />}>Learn more</PopoverTrigger>
            <PopoverContent>
              <PopoverHeader>
                <PopoverTitle>Device control</PopoverTitle>
                <PopoverDescription>Only the Owner can allow device control for an integration.</PopoverDescription>
              </PopoverHeader>
            </PopoverContent>
          </Popover>

          <Tooltip>
            <TooltipTrigger render={<Button variant="secondary" size="icon-m" aria-label="Pair display" />}>
              <Icon icon={QrCodeIcon} />
            </TooltipTrigger>
            <TooltipContent>
              Pair display <Kbd>P</Kbd>
            </TooltipContent>
          </Tooltip>

          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-m" aria-label="Actions for Kitchen panel" />}>
              <Icon icon={MoreVerticalIcon} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem>
                <Icon icon={InformationCircleIcon} />
                View display details
              </DropdownMenuItem>
              <DropdownMenuItem>
                <Icon icon={QrCodeIcon} />
                Pair display
              </DropdownMenuItem>
              <DropdownMenuItem>
                <Icon icon={Edit02Icon} />
                Rename
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">
                <Icon icon={Delete02Icon} />
                Revoke pairing
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </KitSection>

      <KitSection title="Feedback" description="Alert, Toast, Badge, Spinner and Skeleton. Status always carries a word or icon, never colour alone.">
        <div className="grid max-w-3xl gap-6">
          <div className="grid gap-3">
            <Alert variant="info">
              <Icon icon={InformationCircleIcon} />
              <AlertTitle>Waiting for the display to confirm.</AlertTitle>
              <AlertDescription>This updates when the browser confirms pairing.</AlertDescription>
            </Alert>
            <Alert variant="success">
              <Icon icon={CheckmarkCircle02Icon} />
              <AlertTitle>Desk clock is paired.</AlertTitle>
              <AlertDescription>It shows its pages after the next publication.</AlertDescription>
            </Alert>
            <Alert variant="warning">
              <Icon icon={Alert02Icon} />
              <AlertTitle>The pairing link expired.</AlertTitle>
              <AlertDescription>Create a new link to pair Desk clock.</AlertDescription>
            </Alert>
            <Alert variant="danger">
              <Icon icon={Alert02Icon} />
              <AlertTitle>Can’t reach Haku.</AlertTitle>
              <AlertDescription>Check the connection and try again.</AlertDescription>
            </Alert>
          </div>
          <Row label="Toast">
            <Button variant="secondary" onClick={() => toast.success("Link copied.")}>
              <Icon icon={Copy01Icon} />
              Copy link
            </Button>
            <Button
              variant="secondary"
              onClick={() => toast("Display renamed.", { action: { label: "Undo", onClick: () => toast.info("Rename undone.") } })}
            >
              Rename with undo
            </Button>
            <Button variant="secondary" onClick={() => toast.error("Haku couldn’t create the link. Try again.")}>
              Show error
            </Button>
          </Row>
          <Row label="Badge">
            <Badge>Queued</Badge>
            <Badge tone="accent">Draft</Badge>
            <Badge tone="success">Online</Badge>
            <Badge tone="warning">Stale</Badge>
            <Badge tone="danger">Error</Badge>
            <Badge tone="info">Pending</Badge>
          </Row>
          <Row label="Spinner">
            <Spinner label="Loading displays" />
            <Avatar size="sm">
              <AvatarFallback>MI</AvatarFallback>
            </Avatar>
            <Avatar>
              <AvatarFallback>KA</AvatarFallback>
            </Avatar>
            <span className="inline-flex items-center gap-1 text-text-secondary">
              Search <Kbd>⌘</Kbd>
              <Kbd>K</Kbd>
            </span>
          </Row>
          <Row label="Skeleton">
            <div className="grid w-72 gap-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-4 w-56" />
              <Skeleton className="h-8 w-full" />
            </div>
          </Row>
        </div>
      </KitSection>

      <KitSection title="Table" description="Tinted header band, uppercase mono labels and 56 px rows. Page templates add edge-to-edge layout in a later slice.">
        <div className="overflow-hidden rounded-lg border border-border-default">
          {/* Inside a bordered container the header's own top rule would double up. */}
          <Table className="[&_thead_tr]:border-t-0">
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Space</TableHead>
                <TableHead>Published</TableHead>
                <TableHead className="w-12">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {displays.map(display => (
                <TableRow key={display.name}>
                  <TableCell>
                    <span className="block truncate">{display.name}</span>
                    <span className="block truncate text-studio-small text-text-tertiary">{display.meta}</span>
                  </TableCell>
                  <TableCell>{display.space}</TableCell>
                  <TableCell>
                    <Badge tone={display.tone}>{display.published}</Badge>
                  </TableCell>
                  <TableCell>
                    <Button variant="ghost" size="icon-s" aria-label={`Actions for ${display.name}`}>
                      <Icon icon={MoreVerticalIcon} />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </KitSection>
    </>
  )
}
