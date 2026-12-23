import { findPreset, presetSuggestion, suggestionMatches, type WidgetSuggestionCandidate } from "@haku/contracts/widgets"
import type { CatalogEntry } from "./catalog"
import type { DraftWidget } from "./model"
import type { BindableLight } from "./widget-inspector"

/**
 * What Studio knows of a resource to match a preset's hints (HAK-491): its name, its device class (the catalog's, else the
 * one its current report carries) and the unit of its current report for the input's capability, else of any report.
 */
export function suggestionCandidate(item: BindableLight, capability: string): WidgetSuggestionCandidate {
  const reports = Object.entries(item.values ?? {}).sort(([a], [b]) => Number(b === capability) - Number(a === capability))
    .flatMap(([, report]) => report && typeof report === "object" ? [report as Record<string, unknown>] : [])
  const field = (name: string) => reports.map(report => report[name]).find((value): value is string => typeof value === "string" && value.length > 0)
  return { label: item.label, deviceClass: item.deviceClass ?? field("deviceClass") ?? null, unit: field("unit") ?? null }
}

/**
 * Which resources suit an input of a widget added from a preset, so the picker lists them first under Suggested. None
 * when the widget has no preset, its package no longer offers it, or the preset gives no hints for this input.
 */
export function presetSuggests(entry: CatalogEntry | undefined, widget: Pick<DraftWidget, "preset">, input: string, capability: string) {
  const suggest = entry && presetSuggestion(findPreset(entry.manifest, widget.preset), input)
  return suggest ? (item: BindableLight) => suggestionMatches(suggest, suggestionCandidate(item, capability)) : undefined
}
