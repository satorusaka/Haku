export { displayZooms, displayZoomSchema, gridProfileSchema, overlaps } from './display.ts'
export type { DisplayZoom, GridProfile, Orientation, Placement } from './display.ts'
export { isSegmentedShowMode, segmentedRows, type SegmentedArrangement, type SegmentedShowMode } from './segmented-layout.ts'
export { targetFits, targetFloor, targetRowsFit } from './target-fit.ts'
export { compareVersions, isNewerVersion } from './versions.ts'
export { fieldIssues } from './messages.ts'
export type { FieldIssue } from './messages.ts'

export { builtInCoverId, isBuiltInCover, withBuiltInCovers, withoutBuiltInCovers, withoutRemovedWidgets, withoutWorkBoard, workBoardWidgets, v1BackgroundSchema, v1BoundResourceIds, v1FollowsHousehold, v1HouseholdBinding, v1ImageBlurSigma, v1ConfigurationSchema, v1DraftParkingSchema, v1InputEntriesSchema, v1PublicationIssues, v1ShaderPresets } from './v1-publication.ts'
export type { V1Background, V1ImageFilter, V1Binding, V1Configuration, V1DraftParking, V1InputEntries } from './v1-publication.ts'
export {
  providerArgumentsSchema, providerBatchSize, providerCapabilityNameSchema, providerCapabilitySchema, providerFrameBytes, providerFrameSchema,
  providerHouseholdSchema, providerInvocationSchema, providerMaxResources, providerResourceKeySchema, providerResourceSchema,
} from './v1-provider.ts'
export type { ProviderFrame, ProviderInvocation, ProviderResource } from './v1-provider.ts'
export { v2SettingDeclaration, v2SettingDefaults, v2SettingValueIssue } from './v2-settings.ts'
export type { V2Choices, V2FixedChoice, V2SettingDeclaration, V2SettingValue } from './v2-settings.ts'
export { extensionIconParts, iconNameMaxLength, iconNames, iconNameSchema, iconNamesIn, isExtensionIconName, isIconName, isMaterialIconName, localIconNamePattern } from './icons.ts'
export { extensionIconLimits, extensionIconSchema, extensionIconSetSchema, iconDrawingOf, pathCommandCount, pathDataIssue } from './extension-icons.ts'
export type { ExtensionIcon, ExtensionIconSet } from './extension-icons.ts'
export { extensionImageLimits, extensionImageNameSchema, extensionImageParts, extensionImageWidths, imageNamesIn, isExtensionImageName, localImageNamePattern, v1ExtensionImageSchema, v1ExtensionImagesSchema } from './extension-images.ts'
export type { ExtensionImageName, V1ExtensionImage, V1ExtensionImages } from './extension-images.ts'
export { climateOptionIcons } from './climate-option-icons.ts'
export { materialForMdi, mdiCuratedIcons } from './mdi-icons.ts'
export type { ExtensionIconName, IconName, MaterialIconName } from './icons.ts'
export {
  v2ActionNameSchema, v2CapabilityDefinitionSchema, v2CapabilityLimits, v2StandardCapabilities, v2CapabilityNameSchema, v2CapabilityRegistry, v2CapabilityReportMaxBytes, v2ReportValidator,
  v2ControlArgument, v2ResolveField, v2SampleValue, v2StandardCapabilityDefinitions, v2ValueValidator, v2WeatherConditions, v2WorstCaseValue, v2GroupMembersSchema, v2CombinableCapabilities,
} from './v2-capabilities.ts'
export { hakuCapabilities, hakuReportItems } from './v2-haku-capabilities.ts'
export type { V2ArgumentsSchema, V2ArraySchema, V2CapabilityDefinition, V2ObjectSchema, V2ScalarSchema, V2ValueSchema } from './v2-capabilities.ts'
export type { V2CapabilityContract, V2CapabilityRegistry } from './v2-capabilities.ts'
export { hoistGroupMembers, v1GroupMemberCapabilities, withGroupMembers } from './v1-group-members.ts'
export type { V1GroupMembers } from './v1-group-members.ts'
export {
  v1CommandRequestSchema, v1CommandSchema, v1DisplayFrameMaxBytes, v1DisplayStreamSchema,
  v1DisplaySettingsSubprotocol, v1IconDrawingsSchema, v1DisplaySubprotocol, v1ManualNavigationSchema, v1RuntimeSnapshotSchema, v1SmartRotateSignals, v1DisplayEventSchema,
  v1SnapshotMaxBytes, v1WidgetVersionSchema, v1StoredPackageSchema, v1CapabilityListSchema,
} from './v1-runtime.ts'
export type {
  V1Command, V1IconDrawings, V1CommandRequest, V1DisplayStreamFrame, V1ManualNavigation, V1Navigation, V1DisplayEvent, V1RuntimeInputState, V1RuntimeSnapshot,
  V1RuntimeWidgetState, V1WidgetVersion, V1CapabilityList,
} from './v1-runtime.ts'
export {
  v1AccountPageSchema, v1AccountSchema, v1AuthStateSchema, v1HouseholdAccountSchema, v1HttpProblemSchema, v1InvitationSchema, v1OidcRedirectSchema,
  v1PendingInvitationPageSchema, v1PendingInvitationSchema,
  v1PairingSessionSchema, v1SessionListSchema, v1SpaceMemberPageSchema, v1SpacePageSchema, v1SpaceSchema,
} from './v1-http.ts'
export {
  v1DisplayDraftSchema, v1DisplayPageSchema, v1DisplayRevisionPageSchema, v1DisplayRevisionSchema, v1DisplaySummarySchema,
  v1InstalledWidgetPageSchema, v1WidgetIntegrationListSchema, v1WidgetIntegrationSchema, v1IntegrationConnectionSchema, v1IntegrationSettingOptionsSchema, v1IntegrationRuntimeSchema, v1IntegrationRuntimeLocationSchema, v1IntegrationAccessSchema, v1IntegrationSignInSchema, v1IntegrationSignInResponseSchema, v1IntegrationSignInStartSchema, v1IntegrationDeviceSignInSchema, v1IntegrationAddressTestSchema, v1IntegrationAddressAccountSchema, v1IntegrationAddressCheckSchema, v1IntegrationRuntimeCertificatePageSchema, v1IntegrationImpactSchema, v1IntegrationProviderSchema, v1IntegrationProviderListSchema, v1IntegrationReplacementPlanSchema, v1IntegrationReplacementSchema, v1IntegrationReplacementUndoSchema, v1IntegrationPageSchema, v1IntegrationSchema, v1IntegrationTestSchema, v1IntegrationWriteImpactPageSchema, v1PairingPageSchema, v1LargestResourcePage, v1LargestWidgetPage, v1ResourcePageSchema,
  v1BackgroundImagePageSchema, v1BackgroundImageSchema, v1BackgroundImageUsageSchema,
  v1AboutSchema, v1AboutReleasesSchema, v1OwnerAuditPageSchema, v1SpaceResourcePageSchema, v1ResourceEnablementSchema, v1ResourceColorSchema, v1OwnerOverviewSchema, v1OwnerDisplayLiveSchema,
} from './v1-studio.ts'
export type { V1About, V1AboutReleases, V1OwnerOverview, V1IntegrationProvider, V1WidgetIntegration, V1DisplayLoss, V1IntegrationImpact, V1IntegrationReplacement, V1IntegrationReplacementPlan, V1IntegrationAddressTest, V1IntegrationAddressAccount, V1IntegrationAddressCheck, V1IntegrationAccess, V1IntegrationDeviceSignIn, V1IntegrationSignIn, V1IntegrationSettingAnswer, V1IntegrationSettingOption } from './v1-studio.ts'

export const referenceProfile = { cols: 10, rows: 6, widthCssPx: 800, heightCssPx: 480, paddingCssPx: 12, gapCssPx: 8, zoom: 100 as const }

export {
  extensionDigestSchema, extensionIconMaxBytes, extensionIconPixels, extensionIdSchema, extensionLabelSchema, extensionRepositorySchema, extensionVersionSchema, hakuVersionSchema,
  v1ExtensionConnectionSettingValueSchema, v1ExtensionCatalogSchema, v1CommunityCatalogSchema, v1ExtensionManifestSchema,
  v1ExtensionConnectionSettingTypes, connectionSettingType, connectionSettingDefault, connectionSettingValueIssue, parseConnectionSettingValue, readSettingAddress,
  dateLimit, parseSettingFields, readFound, readListItems, readPicked, readSettingRange, settingFieldIssues, settingForm, settingSearch, settingFieldsText, settingProblem, settingValueText, v1ExtensionSettingFieldSchema, visibleSettings,
  apiKeyCreateSchema, apiKeyPage, apiKeyScheme, connectionSettingsMax, choiceCodeMax, choicesMaxItems, readChoices, readLocation, settingChoiceSchema,
  addressesMaxItems, readAddressAccounts, readAddressEdits, readAddresses, readGuideStep, readSecretAddress, shownAddressAccounts, shownAddresses,
} from './v1-extensions.ts'
export type { ApiKeyCreate, V1ExtensionConnectionSetting, V1ExtensionConnectionSettingType, V1ExtensionManifest, V1ExtensionSettingField, V1SettingDateLimit, V1SettingListItem, V1SettingSearch, V1LocationSettingValue, V1SavedAddress, V1SavedAddressAccount, V1SettingChoice, V1ShownAddress, V1ShownAddressAccount } from './v1-extensions.ts'
export {
  chosenPhotoKind, photoCollectionSchema, photoCursorSchema, photoImageSchema, photoPageMax, photoPathSchema, photoPickKindSchema, photoPickSchema,
  photoThumbnailSchema, resolvedPhotosMax, runtimePhotosSchema, sourcePhotoSchema,
} from './photos.ts'
export {
  chosenPhotosMax, displayPhotosSchema, labelledPickSchema, photoPageSchema, photoPlaylistSchema, photoPreviewRequestSchema, photoPreviewSchema, photoSelectionSchema, photoSourceListSchema, photoSourceSchema, playlistPhotoSchema,
} from './photos.ts'
export type {
  DisplayPhotos, LabelledPick, PhotoCollection, PhotoImage, PhotoPageView, PhotoPick, PhotoPlaylist, PhotoPreview, PhotoSelection, PhotoSource, PhotoThumbnail,
  PlaylistPhoto, SourcePhoto,
} from './photos.ts'
export {
  runtimeHistorySchema,
  runtimeHostSchema, runtimeIssues, runtimeLiveSchema, runtimeLocalSchema, runtimeNetworkSchema, runtimeProtocols, runtimePicturesSchema, runtimeRefreshSecondsSchema,
  runtimeOAuthHakuAddress, runtimeOAuthHost, runtimeOAuthIssues, runtimeOAuthReservedParams, runtimeOAuthSchema, runtimeSettingKeySchema, runtimeStorageBytesSchema, runtimeWidening, sameOAuthProvider,
  v1ExtensionRuntimeSchema, validTopicFilter,
} from './v1-extension-runtime.ts'
export { isEventKind, runtimeEventLimits, runtimeEventsSchema, suggestedReaction, displayEventKinds } from './widgets/events.ts'
export type { DisplayReaction } from './widgets/events.ts'
export type { RuntimeEventDeclaration } from './widgets/events.ts'
export type { RuntimeOAuth, V1ExtensionRuntime, V1RuntimeWidening } from './v1-extension-runtime.ts'

export {
  availableZooms, fullPageRoom, generateGrid, gridCellLimits, gridFits, gridGapCssPx, gridMetrics, gridPaddingCssPx, gridPitch, gridRect, gutterSteps, isGeneratedGrid, referencePitchCssPx, withGutter,
} from './grid-geometry.ts'
export { calibratedConfiguration, leftOutWidgets, refitParking, remapPlacements, switchedProfile, withProfile } from './recalibration.ts'
export { pageProfile, pageZoomAvailable, remapPages, setPageZoom } from './page-grid.ts'
export type { LeftOut } from './page-grid.ts'
export {
  v1ExtensionActivationSchema, v1ExtensionBrowseSchema, v1ExtensionInstalledListSchema, v1ExtensionPreviewSchema, v1ExtensionReleaseListSchema, v1ReleaseNoteSchema, v1ExtensionUpdateCheckSchema, v1ExtensionTestBuildCheckSchema, v1ExtensionDeveloperModeSchema, v1ExtensionCommunitySchema, v1ExtensionUpdateStateSchema, v1ExtensionUpdateWaitingSchema, v1ExtensionUpdatePolicySchema, v1ExtensionHouseholdPolicySchema,
  v1ExtensionSourceListSchema, v1ExtensionSourceSchema, v1ExtensionSummarySchema, v1GitHubAccountSchema, v1GitHubDeviceFlowSchema, v1GitHubDeviceStatusSchema, v1ExtensionDetailSchema, v1ExtensionImpactSchema, v1ExtensionRemovalSchema, v1ExtensionUpdateImpactSchema, v1ExtensionIconListSchema, v1ExtensionImageListSchema,
} from './v1-extension-studio.ts'
export {
  extensionComputerCodeSchema, v1ExtensionComputerBuildSchema, v1ExtensionComputerCodeSchema, v1ExtensionComputerFoundSchema, v1ExtensionComputerInstallSchema,
  v1ExtensionComputerListSchema, v1ExtensionComputerRequestSchema, v1ExtensionComputerRequestedSchema, v1ExtensionComputerSchema, v1ExtensionComputerStatusSchema,
} from './v1-extension-computers.ts'
export type { V1ExtensionComputer, V1ExtensionComputerBuild, V1ExtensionComputerRequest, V1ExtensionComputerStatus } from './v1-extension-computers.ts'
export type { V1ExtensionOrigin, V1ExtensionPreview, V1ExtensionReleaseList, V1ExtensionRemoval, V1ExtensionUpdateImpact, V1ExtensionIconList, V1ExtensionTestBuildCheck, V1ExtensionSummary, V1ReleaseNote, V1ExtensionUpdateState } from './v1-extension-studio.ts'

export {
  defaultDisplaySettings, defaultHouseholdFormats, firstWeekday, isLocale, isTimeZone, v1AppearanceScheduleSchema, v1DisplaySettingsDocumentSchema, v1DisplaySettingsSchema,
  v1DisplaySettingsWriteSchema, v1HouseholdFormatsSchema, v1HouseholdLocationSchema, v1HouseholdSchema, v1HouseholdTimeZoneWriteSchema, v1LocalSettingsImportSchema, v1PinVerifierSchema,
  v1RuntimeHouseholdSchema, v1RuntimeSettingsSchema, v1SettingsPinWriteSchema, v1ViewportSchema, v1CalibrationSchema, v1CalibrationRequestSchema,
} from './v1-display-settings.ts'
export type {
  V1AppearanceSchedule, V1Calibration, V1CalibrationRequest, V1DisplaySettings, V1DisplaySettingsDocument, V1Household, V1HouseholdFormats, V1HouseholdLocation, V1RuntimeHousehold, V1RuntimeSettings,
} from './v1-display-settings.ts'
export {
  householdDefaultCapabilities, v1HouseholdBindingFor, v1HouseholdDefaultsDocumentSchema, v1HouseholdDefaultsSchema, v1HouseholdFollows,
  v1HouseholdSourceSchema, v1ResolvedHouseholdDefaultsSchema,
} from './v1-household-defaults.ts'
export type { V1HouseholdDefaults, V1HouseholdDefaultsDocument, V1HouseholdSource, V1ResolvedHouseholdDefaults } from './v1-household-defaults.ts'
export { v1CombineInputs, v1MergeCalendars } from './v1-combine.ts'
export type { V1CombineSource } from './v1-combine.ts'
export {
  displayRequestCodeAlphabet, displayRequestCodeLength, displayRequestCodeSchema, displayRequestSecretHeader,
  formatDisplayRequestCode, normalizeDisplayRequestCode, parseNotificationFeed,
  v1DisplayPresenceReportSchema, v1DisplayRequestApproveSchema, v1DisplayRequestApprovedSchema, v1DisplayRequestCheckInSchema,
  v1DisplayRequestCreateSchema, v1DisplayRequestCreatedSchema, v1DisplayRequestListSchema, v1DisplayRequestSchema,
  v1DisplayScreenSchema, v1NotificationFeedSchema, v1NotificationKinds, v1NotificationReadSchema, v1NotificationSchema,
  describeBrowser, v1ScreenClientSchema, v1ScreenReportSchema,
  v1DisplayActivityPageSchema, v1DisplayActivitySchema, v1DisplayReloadSchema, v1DisplayUpdateSchema,
} from './v1-display-requests.ts'
export type {
  V1DisplayPresenceReport, V1DisplayRequest, V1DisplayRequestApprove, V1DisplayRequestCheckIn, V1DisplayRequestCreated,
  V1DisplayScreen, V1Notification, V1ScreenClient, V1ScreenReport,
  V1DisplayActivity, V1DisplayReload, V1DisplayUpdate,
} from './v1-display-requests.ts'
export {
  v1StudioChangeSchema, v1StudioFrameMaxBytes, v1StudioOwnerTopics, v1StudioSilenceMs, v1StudioStreamSchema, v1StudioSubprotocol,
  v1StudioTopics, v1StudioTopicSchema, v1StudioClientSchema, v1StudioResourceValuesSchema, v1StudioWatchMax,
} from './v1-studio-stream.ts'
export type { V1StudioChange, V1StudioClientFrame, V1StudioResourceValues, V1StudioStreamFrame, V1StudioTopic } from './v1-studio-stream.ts'
