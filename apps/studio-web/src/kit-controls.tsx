import { InformationCircleIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { toast } from 'sonner'
import { SecretInput } from '@studio/components/secret-input'
import { Alert, AlertDescription, AlertTitle } from '@studio/components/ui/alert'
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@studio/components/ui/alert-dialog'
import { Badge } from '@studio/components/ui/badge'
import { Button } from '@studio/components/ui/button'
import { Checkbox } from '@studio/components/ui/checkbox'
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from '@studio/components/ui/combobox'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@studio/components/ui/dropdown-menu'
import { Input } from '@studio/components/ui/input'
import { Kbd } from '@studio/components/ui/kbd'
import { Popover, PopoverContent, PopoverTrigger } from '@studio/components/ui/popover'
import { RadioGroup, RadioGroupItem } from '@studio/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@studio/components/ui/select'
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from '@studio/components/ui/sheet'
import { Skeleton } from '@studio/components/ui/skeleton'
import { Switch } from '@studio/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@studio/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@studio/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@studio/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@studio/components/ui/tooltip'

const spaces = ['Home', 'Kitchen', 'Office']
const buttonVariants = ['default', 'secondary', 'ghost', 'destructive'] as const
const buttonStates = ['Default', 'Disabled', 'Loading'] as const

export function KitControls() {
  return (
    <div className="space-y-8">
      <section aria-labelledby="kit-buttons" className="space-y-3">
        <h3 id="kit-buttons" className="text-studio-subheading">Buttons</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          {buttonVariants.map(variant => (
            <div key={variant} className="space-y-2">
              <p className="text-studio-caption text-text-secondary capitalize">{variant === 'default' ? 'Primary' : variant === 'destructive' ? 'Danger' : variant}</p>
              {(['sm', 'default'] as const).map(size => (
                <div key={size} className="flex flex-wrap gap-2">
                  {buttonStates.map(state => (
                    <Button key={state} variant={variant} size={size} disabled={state === 'Disabled'} loading={state === 'Loading'}>{state}</Button>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="kit-fields" className="space-y-3">
        <h3 id="kit-fields" className="text-studio-subheading">Fields</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5">Input<Input placeholder="Display name" /></label>
          <div className="grid gap-1.5"><label htmlFor="kit-secret">Secret input</label><SecretInput id="kit-secret" defaultValue="Sample secret" /></div>
          <label className="grid gap-1.5">Invalid input<Input aria-invalid="true" aria-describedby="kit-error" /><span id="kit-error" className="text-studio-caption text-status-danger">Enter a display name.</span></label>
          <label className="grid content-start gap-1.5">Disabled input<Input disabled placeholder="Display name" /></label>
          <div className="grid gap-1.5">
            <label id="kit-select-label">Select</label>
            <Select items={spaces.map(space => ({ value: space, label: space }))} defaultValue={spaces[0]}>
              <SelectTrigger className="w-full" aria-labelledby="kit-select-label"><SelectValue /></SelectTrigger>
              <SelectContent>{spaces.map(space => <SelectItem key={space} value={space}>{space}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="kit-combobox">Combobox</label>
            <Combobox items={spaces}>
              <ComboboxInput id="kit-combobox" placeholder="Find a Space" showClear />
              <ComboboxContent>
                <ComboboxEmpty>No matching Spaces.</ComboboxEmpty>
                <ComboboxList>{(space: string) => <ComboboxItem key={space} value={space}>{space}</ComboboxItem>}</ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>
        </div>
      </section>

      <section aria-labelledby="kit-selection" className="space-y-3">
        <h3 id="kit-selection" className="text-studio-subheading">Selection</h3>
        <div className="flex flex-wrap gap-x-8 gap-y-4">
          <div className="grid gap-2">
            <label className="flex min-h-7 items-center gap-2"><Checkbox defaultChecked /> Checked</label>
            <label className="flex min-h-7 items-center gap-2"><Checkbox indeterminate /> Mixed</label>
            <label className="flex min-h-7 items-center gap-2"><Checkbox disabled /> Disabled</label>
          </div>
          <RadioGroup aria-label="Orientation" defaultValue="landscape" className="w-fit">
            <label className="flex min-h-7 items-center gap-2"><RadioGroupItem value="landscape" /> Landscape</label>
            <label className="flex min-h-7 items-center gap-2"><RadioGroupItem value="portrait" /> Portrait</label>
          </RadioGroup>
          <div className="grid content-start gap-2">
            <label className="flex min-h-7 items-center gap-2"><Switch defaultChecked /> On</label>
            <label className="flex min-h-7 items-center gap-2"><Switch /> Off</label>
          </div>
          <ToggleGroup defaultValue={['table']} aria-label="View">
            <ToggleGroupItem value="table">Table</ToggleGroupItem>
            <ToggleGroupItem value="list">List</ToggleGroupItem>
          </ToggleGroup>
        </div>
        <Tabs defaultValue="overview">
          <TabsList variant="line"><TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="pages">Pages</TabsTrigger></TabsList>
          <TabsContent value="overview">Display status</TabsContent>
          <TabsContent value="pages">Home page</TabsContent>
        </Tabs>
      </section>

      <section aria-labelledby="kit-overlays" className="space-y-3">
        <h3 id="kit-overlays" className="text-studio-subheading">Overlays and feedback</h3>
        <div className="flex flex-wrap gap-2">
          <AlertDialog>
            <AlertDialogTrigger render={<Button variant="secondary" />}>Open alert dialog</AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader><AlertDialogTitle>Remove Desk clock?</AlertDialogTitle><AlertDialogDescription>Its pairing will end.</AlertDialogDescription></AlertDialogHeader>
              <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel></AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <Sheet>
            <SheetTrigger render={<Button variant="secondary" />}>Open sheet</SheetTrigger>
            <SheetContent><SheetHeader><SheetTitle>Display details</SheetTitle><SheetDescription>Review the current profile.</SheetDescription></SheetHeader><SheetFooter><SheetClose render={<Button variant="secondary" />}>Close sheet</SheetClose></SheetFooter></SheetContent>
          </Sheet>
          <Popover>
            <PopoverTrigger render={<Button variant="secondary" />}>Open popover</PopoverTrigger>
            <PopoverContent>Filter displays by Space.</PopoverContent>
          </Popover>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger render={<Button variant="secondary" />}>Show tooltip</TooltipTrigger>
              <TooltipContent>Find a display <Kbd>⌘K</Kbd></TooltipContent>
            </Tooltip>
          </TooltipProvider>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="secondary" />}>Open menu</DropdownMenuTrigger>
            <DropdownMenuContent><DropdownMenuItem onClick={() => toast.info('Display selected')}>Select display</DropdownMenuItem></DropdownMenuContent>
          </DropdownMenu>
          <Button variant="secondary" onClick={() => toast.success('Changes saved')}>Show toast</Button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {(['info', 'success', 'warning', 'destructive'] as const).map(variant => (
            <Alert key={variant} variant={variant} role="status">
              <HugeiconsIcon icon={InformationCircleIcon} aria-hidden="true" />
              <AlertTitle className="capitalize">{variant === 'destructive' ? 'Error' : variant}</AlertTitle>
              <AlertDescription>Display status message.</AlertDescription>
            </Alert>
          ))}
        </div>
      </section>

      <section aria-labelledby="kit-table" className="space-y-3">
        <h3 id="kit-table" className="text-studio-subheading">Table and skeleton</h3>
        <Table>
          <TableHeader><TableRow><TableHead>Display</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>
            <TableRow><TableCell>Desk clock</TableCell><TableCell><Badge>Paired</Badge></TableCell></TableRow>
            <TableRow><TableCell><Skeleton className="h-4 w-24" /></TableCell><TableCell><Skeleton className="h-4 w-14" /></TableCell></TableRow>
          </TableBody>
        </Table>
      </section>
    </div>
  )
}
