# Route Editor & Route Simulator — Complete UI/UX Refactoring and Implementation

## 1. Role and objective

Act as a principal frontend architect, senior React and TypeScript engineer, shadcn/ui specialist, enterprise UI/UX designer and design system architect.

Perform a comprehensive UI/UX refactoring of the existing Route Editor V2 and Route Simulator in our React + TypeScript + shadcn/ui + Tailwind CSS v4 application.

Use the installed shadcn/ui skills, existing component registry, project conventions and official shadcn/ui component compositions as the source of truth.

The current functionality is acceptable, but the interface suffers from poor workspace organization, excessive cards, inefficient screen utilization, inconsistent layouts, weak visual hierarchy, improper component selection, excessive buttons and badges, inconsistent spacing, alignment and typography.

This is not a superficial styling exercise. Rebuild the presentation layer and interaction composition into a professional desktop route configuration studio and real-time simulation workstation.

**Do not stop after generating an audit report or implementation plan. Inspect the repository and proceed with implementation.**

## 2. Scope

Refactor all UI components and views associated with:

- Route Editor V2.
- Route Information.
- Route Identity and split route configuration.
- Source, destination and via waypoints.
- Route map and journey flow.
- Route language selection.
- Front board editor.
- Rear board editor.
- Side board editor.
- In-bus board editor.
- LED preview and simulation controls.
- Simulation creation, selection, duplication, reordering and deletion.
- Text content and rendering properties.
- Stop announcements.
- PAS audio controls.
- Slogans.
- Special messages.
- Announcement chaining.
- Route Simulator.
- Live route map.
- LED board monitoring.
- Playback queues.
- Readiness checks.
- Announcement logs.
- Trip progress.
- Associated dialogs, popovers, menus, tooltips and confirmation flows.

Desktop and laptop viewport optimization only. Mobile and tablet responsiveness are outside the current scope.

Do not modify unrelated application pages.

## 3. Non-negotiable functional constraints

Preserve all existing functionality, business rules and data behavior.

Do not modify:

- Database schemas.
- Supabase queries or API contracts.
- Route data structures.
- Existing TypeScript domain models unless strictly necessary for presentation typing.
- Route validation rules.
- Route generation logic.
- Reverse route functionality.
- Stop coordinates or mapping logic.
- Map routing algorithms.
- LED bitmap generation.
- Font rendering algorithms.
- LED matrix dimensions.
- Text rendering and scrolling algorithms.
- Translation functionality.
- PAS audio generation and playback engines.
- Announcement sequencing and priority rules.
- Simulation timing and movement logic.
- Route persistence and save behavior.
- Existing permissions and authorization.

UI restructuring must not introduce functionality regressions.

Preserve all existing supported configurations, including uncommon and advanced options. Do not simplify the UI by removing functionality.

Reuse existing hooks, services, state management, handlers and domain logic.

## 4. Repository inspection before implementation

Inspect the actual implementation of every in-scope view and its dependencies.

Identify:

- Page entry points and route definitions.
- Shared and page-specific components.
- Existing editor state and selection management.
- Simulation and preview lifecycle.
- Map components.
- Audio playback state.
- Existing shadcn/ui components and variants.
- Theme tokens and CSS overrides.
- Scroll containers.
- Dialog and overlay management.
- Existing keyboard interactions.
- Validation and persistence flows.
- Duplicate UI implementations.

Create a concise internal feature inventory and component dependency map.

Use this inventory to ensure every existing feature remains available after refactoring.

Do not spend the entire task producing documentation. Proceed directly to implementation after understanding the existing code.

## 5. Shared workspace architecture

Create a consistent workspace shell for all Route Editor views.

The shell must contain:

1. Persistent global editor toolbar.
2. Persistent board navigation.
3. View-specific workspace content.
4. Independent scrollable panels where required.
5. Consistent panel headers.
6. Contextual action toolbars.
7. Consistent loading, empty and error states.

Use a viewport-constrained flex or grid architecture.

The workspace should occupy the available application viewport without unnecessary document-level scrolling.

Use appropriate combinations of:

- flex-1
- min-h-0
- min-w-0
- overflow-hidden
- overflow-auto
- CSS grid
- shadcn ResizablePanelGroup

Avoid hardcoded viewport calculations such as subtracting arbitrary pixel values from 100vh.

Prefer a parent-controlled layout where the toolbar and navigation occupy their natural height and the workspace fills the remaining space.

Every panel must have a clearly defined scroll owner.

Avoid nested vertical scrolling within the same panel.

Panel headers and essential actions must remain visible while panel content scrolls.

Prevent horizontal overflow, clipped controls and content-driven panel expansion.

## 6. Global editor toolbar

Rebuild the global toolbar into a single compact and consistent header.

Left section:

- Back navigation.
- Route editor title or breadcrumb.
- Route number.
- Source-to-destination summary.
- Saved, unsaved, saving or error state.

Right section:

- Simulate Route.
- Existing theme-related action.
- JSON action.
- Fullscreen action.
- Update Route or Create Route.

Use the following hierarchy:

- Update/Create Route: primary button.
- Simulate Route: secondary or outline button.
- Theme, JSON and fullscreen: compact ghost or secondary actions with tooltips where appropriate.

Do not render every action with the same visual weight.

Do not place the entire route title inside multiple decorative badges.

Use normal typography for the route number and route summary.

Use a compact status indicator for save state.

Keep toolbar height approximately 48–56px.

The toolbar must not move or change its overall structure when switching between Route Info, Front, Rear, Side and In-bus views.

Preserve existing navigation and save semantics.

## 7. Persistent board navigation

Replace the current oversized purple navigation rail with compact, consistent horizontal workspace tabs below the global toolbar.

Navigation items:

- Route Information.
- Front Board.
- Rear Board.
- Side Board.
- In-bus Board.

Preserve the existing board order if it has functional significance.

Use appropriate Lucide icons and readable labels.

Do not rely exclusively on abbreviations such as RI, F, R, S and I.

Use shadcn Tabs or an equivalent semantic navigation component depending on existing routing architecture.

Selected state:

- Primary-colored text.
- Clear underline or subtle selected background.
- Accessible selected state.

Inactive state:

- Muted foreground.
- No unnecessary filled card background.

Navigation must remain in the same position across all editor views.

Do not reset editor state, selected simulations or unsaved changes when switching boards unless that is existing intentional behavior.

## 8. Route Information workspace

Replace the current three equal-width columns with a two-panel workspace.

Recommended layout:

- Left route configuration panel: approximately 360–440px.
- Right map and journey workspace: remaining available width.

Use resizable panels where beneficial.

The map should receive the majority of available workspace.

### 8.1 Route identity

Use a flat form section instead of a decorative card.

Include:

- Route number.
- Split route switch.
- Secondary route number when enabled.
- Separator when applicable.

Use compact field groups with consistent label placement.

Place the split route switch inline with its label.

Remove the standalone oversized split-route card.

Show dependent fields only when applicable according to existing business rules.

Preserve validation and all supported separator values.

### 8.2 Origin, destination and waypoints

Create one unified Journey Stops section.

Present the ordered journey using:

- Source.
- Intermediate waypoints.
- Destination.

Use a compact ordered list with a subtle connecting timeline.

Use source and destination indicators only where they communicate meaningful information.

Use searchable comboboxes for stop catalog selection.

Preserve custom stop creation and editing.

Move Clear, Custom and related secondary actions into contextual controls where appropriate.

Do not display multiple large buttons above every field.

For intermediate stops:

- Provide a drag handle.
- Show stop sequence number.
- Show stop name.
- Show relevant distance or mapping status when available.
- Provide a contextual action menu.

Preserve move up, move down, edit and delete functionality.

If drag-and-drop is available, retain accessible alternatives for reordering.

Do not show four permanently visible bordered buttons on every waypoint row.

Place Add Waypoint in a predictable position within the stop list.

Place Reverse Route in the Journey Stops section header.

Preserve all existing confirmation and reversal behavior.

### 8.3 Route languages

Remove the permanent full-height language column.

Replace it with a compact searchable multi-select.

Use shadcn Popover + Command + Checkbox or the project's existing equivalent.

Requirements:

- Search by language name or code.
- Display all existing supported languages.
- Display selected languages as compact removable chips.
- Show selected count.
- Preserve selection order where relevant to display or announcement sequencing.
- Preserve all existing language constraints.
- Support keyboard navigation.
- Provide clear selected and unselected states.

If language ordering is currently supported, retain its controls in an appropriate compact composition.

Do not use oversized language cards for simple checkbox selection.

### 8.4 Map workspace

Make the map fill the available right workspace.

Place route summary and map actions in a compact toolbar.

Display:

- Total driving distance.
- Stop count.
- Route direction.
- Mapped stop count.
- Existing mapping or routing status.

Group map actions:

- Preview navigation.
- Edit route path.
- Fit route.
- Existing map controls.

Use floating map controls where appropriate without obscuring important map content.

Do not duplicate controls already provided by the map SDK.

Improve marker labels and visual hierarchy.

Reduce overlapping stop labels by using selected-stop emphasis, zoom-aware labels or existing SDK-supported collision management.

Keep route polyline and stop markers visually prominent.

Synchronize stop selection with the map using existing coordinates and state.

Selecting a stop should highlight its map marker when supported.

Selecting a marker should identify the corresponding stop in the list.

Do not modify route geometry, coordinates or routing behavior.

Remove duplicated full-size journey timeline cards if the same information can be presented in the unified Journey Stops list.

Preserve all unique timeline information, distances and interactions.

## 9. Shared board editor workspace

Create one reusable Board Editor Workspace for Front, Rear, Side and applicable In-bus board views.

Use a three-panel desktop studio architecture:

- Left: simulation or content navigator.
- Center: LED preview and selected simulation content.
- Right: contextual properties inspector.

Recommended initial widths:

- Left panel: 240–280px.
- Right panel: 300–340px.
- Center panel: remaining available width.

Use appropriate minimum widths and resizable boundaries.

Do not implement completely different workspace layouts for each external board.

Board-specific differences must be driven by existing configuration and capabilities.

The navigation and properties inspector should remain predictable across boards.

## 10. Simulation navigator

Replace the existing full-width simulation cards with a compact selectable simulation list.

Each item should contain:

- Simulation sequence number.
- Simulation name or format.
- Relevant simulation type.
- Compact content summary.
- Optional lightweight LED thumbnail if it can be implemented without creating unnecessary rendering instances.
- Selected state.
- Contextual action menu.

Do not render all text-zone configurations as large nested cards inside every simulation list item.

Only the selected simulation should expose its full editing content.

Provide:

- Add Simulation.
- Auto Play.
- Copy To.
- Reorder.
- Duplicate.
- Delete.
- Delete All.
- All other existing simulation operations.

Place Add Simulation as the primary contextual action in the navigator.

Place less frequent operations in an overflow menu or appropriate secondary toolbar.

Use AlertDialog for destructive confirmations.

Make the selected simulation immediately identifiable using a subtle selected surface and primary accent.

Selection must not rely on a tiny purple number badge alone.

Ensure selected items scroll into view when necessary.

Maintain stable selection after duplication, reordering and deletion.

Use existing selection rules where defined.

## 11. LED preview workspace

Move the LED preview into the central workspace instead of using a large separate full-width region above the editor.

The preview workspace should contain:

- Board name.
- Matrix dimensions.
- Current simulation index.
- Preview canvas.
- Playback controls.
- Zoom controls.
- Fit action.
- Existing preview-related settings.

Preserve exact LED matrix aspect ratios.

Do not stretch or distort rendered bitmap content.

The preview must adapt to the available center panel width.

Avoid oversized white frames, unnecessary shadows and excessive padding around the LED board.

Use a neutral canvas background and a simple hardware-style preview boundary.

Group related controls into a compact toolbar.

Display matrix dimensions and slide position as secondary text rather than multiple decorative badges.

Preserve all existing zoom and scrolling behavior.

Handle the following states explicitly:

- Loading.
- Rendering in progress.
- No simulation selected.
- No content configured.
- Rendering error.
- Valid intentionally blank display.

Do not treat every black preview as an error.

Investigate unexpected blank previews and ensure stale asynchronous results cannot overwrite the current selection.

Do not alter bitmap generation, LED rendering or font algorithms.

## 12. Selected simulation content

Below the LED preview, display the selected simulation's content structure.

For Single Line:

- Display the applicable text zone.

For Two Line:

- Display the existing route number and destination zones.

For Three Line:

- Display the existing route number, upper line and lower line zones.

Use the actual existing format definitions as the source of truth.

Do not invent new text-zone semantics.

Represent zones using compact selectable rows or an appropriate visual composition.

Each zone should show:

- Zone name.
- Current text.
- Relevant language.
- Concise rendering metadata when useful.

Selecting a zone must update the properties inspector.

Clearly indicate the selected zone.

Avoid large nested cards for each zone.

Keep text content readable and allow long text to be inspected without expanding the entire workspace.

Do not duplicate the same editable field across multiple panels.

## 13. Contextual properties inspector

Move Content & Settings into a consistent right-side properties inspector.

The inspector must reflect the currently selected simulation and text zone.

Display the selected board, simulation or zone context in the inspector header.

Organize properties into logical sections:

### Content

- Text input or textarea based on actual content requirements.
- Language.
- Auto Translate.
- Add Icon.
- Character count where useful.

Use a standard input for short values and textarea for longer text.

Place translation and icon actions close to the text field.

Do not wrap every field inside a separate decorative card.

### Typography

- Text height.
- Font size where supported.
- Font weight.
- Horizontal alignment.
- Vertical alignment.
- Other existing typography options.

Use ToggleGroup for mutually exclusive options such as alignment and weight.

Use Select or ToggleGroup for supported text-height values.

Do not invent unsupported font sizes or heights.

Use consistent selected and disabled states.

### Scroll and motion

- Scroll direction.
- Fixed or scrolling mode.
- Scroll speed.
- Existing motion options.

Use ToggleGroup for direction.

Use Slider or Select for speed only when it matches the existing supported value model.

Preserve all actual speed levels.

Do not replace a nine-level speed model with three values unless the existing UI already provides a lossless mapping.

Disable irrelevant settings when fixed mode is selected.

Provide a tooltip or helper text when the reason for a disabled control is not obvious.

### Layout and rendering

- Slide format.
- Padding.
- Threshold.
- Auto-fit.
- Space width.
- Other existing rendering options.

Use appropriate controls based on the actual data type.

Place simulation-level format controls at simulation level rather than inside unrelated text-zone settings.

### Advanced rendering

Use Collapsible or Accordion for less frequently used rendering settings.

Keep essential properties visible by default.

Advanced settings must remain discoverable.

Do not hide required fields inside collapsed sections.

### Inspector composition rules

Use flat sections separated by Separator.

Avoid card-within-card structures.

Use consistent section headings.

Use compact property rows where appropriate.

Use stacked labels for long or complex fields.

Align controls consistently.

Keep inspector width stable when switching between text zones.

Use one independent scroll container for the inspector.

Preserve existing validation and update behavior.

## 14. In-bus board workspace

Reuse the same editor shell and properties inspector.

Provide a secondary content navigation for:

- Route Info.
- Stops.
- Slogans.
- Special Messages.

Use shadcn Tabs or equivalent semantic navigation.

Keep the LED preview and inspector placement consistent.

Only the content navigator and selected-content details should change according to the active content type.

Do not create unrelated layouts for every tab.

## 15. Stops and announcements

Replace the oversized stop timeline cards with a compact master-detail workflow.

Left navigator:

- Ordered stop sequence.
- Stop name.
- Source, via or destination role.
- Relevant audio or configuration status.

Center workspace:

- Selected stop information.
- LED announcement preview.
- Announcement stage.
- Existing language-specific announcement details.
- Existing audio playback controls.

Right inspector:

- Selected announcement text.
- Language.
- Typography.
- Scroll settings.
- Advanced rendering properties.

Use a clearly selected stop state.

Do not render large sets of repeated language playback buttons across every stop.

Show detailed language and audio controls for the selected stop.

Preserve existing play-all or sequential playback operations if supported.

Keep all announcement stages available:

- None.
- Current.
- Next.
- Arriving.

Use a compact ToggleGroup or RadioGroup for mutually exclusive stage selection.

Position the stage selector close to the announcement preview.

Ensure selected stage, selected stop and selected language are always clear.

Preserve existing stop order and announcement behavior.

## 16. PAS audio controls

Create a reusable audio playback UI component using the existing audio engine.

Where supported, display:

- Human-readable audio title.
- Language.
- Audio availability.
- Play/pause state.
- Loading state.
- Playback progress.
- Duration.
- Error state.

Do not introduce unsupported audio features or fabricate duration and progress values.

Avoid displaying long raw MP3 filenames as primary content.

Show technical filenames through tooltip, expandable metadata or secondary details.

Make playback state visually obvious.

Ensure audio buttons have accessible labels.

Do not create competing playback state managers.

Preserve existing audio concurrency, sequencing and cancellation behavior.

Do not change audio generation, file storage or playback engines.

## 17. Slogans and special messages

Use the shared simulation navigator and selected-item editing architecture.

Each slogan or special message should expose its existing:

- Text.
- Language.
- Rendering properties.
- Audio configuration.
- Trigger.
- Priority.
- Announcement chaining.
- Simulation format.

Display summary information in the navigator.

Display detailed configuration only for the selected item.

Move Chain After Stop Announcement into a clearly labeled Announcement Trigger section.

Preserve all existing trigger options.

Do not bury important trigger configuration inside nested cards.

Use semantic status indicators for meaningful audio availability or priority.

Avoid rendering every piece of metadata as a badge.

Preserve all existing add, duplicate, reorder, copy and delete operations.

## 18. Route Simulator workspace

Rebuild the simulator as an operational monitoring workstation rather than an editor form.

Use a dedicated Simulator Workspace shell with:

1. Persistent simulator toolbar.
2. Persistent trip status summary.
3. Main monitoring workspace.
4. Persistent trip progress footer.

Recommended default workspace:

- Left: live route map, approximately 45–55% of available width.
- Right: LED board monitoring and announcement workspace.

Use resizable panels.

Allow existing map, board and queue visibility controls to remain available.

When a panel is hidden, redistribute available workspace rather than leaving unused columns.

## 19. Simulator toolbar

Group controls by function.

Navigation group:

- Back.
- Route Simulator title.
- Route number.
- Direction.

Playback group:

- Start Trip.
- Existing pause, resume, stop or reset controls.
- Preview Boards.

Simulation settings group:

- Bus speed.
- Playback speed.
- Audio control.
- Language sequence.

View group:

- Map visibility.
- Board visibility.
- Queue visibility.
- Existing fullscreen or layout controls.

Use clear separators between functional groups.

Start Trip should be the primary action when appropriate.

Use existing runtime state to determine available playback actions.

Do not show unsupported actions.

Do not render every control as an equally prominent purple button.

Use ToggleGroup or toggle buttons for independent view visibility where appropriate.

Provide tooltips for icon-only controls.

## 20. Trip status summary

Create a persistent compact trip summary directly below the simulator toolbar.

Display available runtime values such as:

- Current stop.
- Next stop.
- Trip direction.
- Distance covered and total distance.
- Current simulation speed.
- ETA.
- Readiness.
- Current playback or announcement state.

Only display values supported by existing state.

Do not fabricate runtime metrics.

Use clear typography and meaningful status indicators.

Do not place every metric inside an individual card.

Use a single summary surface with compact sections.

Make current and next stop more prominent than secondary metadata.

## 21. Live route map

Make the map fill its assigned workspace.

Preserve:

- Existing route geometry.
- Stop markers.
- Bus position.
- Direction.
- Map controls.
- Announcement-related map interactions.
- Existing map layers.

Improve map readability by reducing simultaneous label clutter.

Emphasize:

- Current bus position.
- Current stop.
- Next stop.
- Selected stop.

Use concise markers for other stops.

Keep detailed stop labels available on selection or appropriate zoom levels.

Do not render multiple overlapping status labels for every stop.

Move redundant current/next/arriving status information into the trip summary or selected-stop details.

Ensure map controls do not overlap route information or essential markers.

Do not modify routing, location or movement logic.

## 22. LED board monitoring

Replace the current four large vertically stacked board cards with a compact monitoring grid.

Default to a 2×2 grid where the available panel width allows readable previews.

Use a one-column layout within the panel if required by board aspect ratio or available space.

Display:

- Front display.
- Side display.
- Rear display.
- Internal display.

Each board monitor should contain:

- Board label.
- Matrix dimensions.
- Current slide position where applicable.
- Existing LED rendering component.
- Meaningful runtime state where available.

Do not distort hardware matrix proportions.

Use compact panel boundaries.

Avoid oversized frames and unnecessary padding.

Ensure all four displays remain readable.

Preserve independent playback behavior for each board.

Do not remount every LED renderer when unrelated simulator state changes.

## 23. Playback and announcement workspace

Create a dedicated workspace below or adjacent to board monitoring.

Organize information using functional tabs:

- Now Playing.
- Playback Queue.
- Announcement Log.

Preserve board-specific queue selection.

Display current announcement prominently.

Where available, show:

- Announcement text.
- Language.
- Associated stop.
- Announcement stage.
- Playback status.
- Priority.
- Audio state.
- Upcoming announcement.

Present queued items as compact ordered rows.

Use separate grouping or filtering for:

- Stop announcements.
- Chained slogans.
- Special messages.
- Slide rotation.

Preserve actual playback ordering and priority semantics.

Do not visually reorder the real queue in a misleading way.

Use a compact event log with timestamps only when available.

Do not display oversized empty cards when the queue is empty.

Use concise contextual empty states.

## 24. Readiness checks

Replace the permanent large readiness card with a compact readiness indicator.

Example:

- Ready — 4/4 checks.
- Configuration incomplete.
- Not ready.

Use Popover or Collapsible to expose existing detailed checks.

Preserve checks for coordinates, routing, audio, prefixes and all other existing requirements.

Do not change readiness validation.

Do not allow simulation to start when existing validation prevents it.

Make blocking issues clear and actionable.

## 25. Trip progress footer

Move trip progress into a persistent footer.

Display existing values such as:

- Progress percentage.
- Progress bar.
- Distance covered.
- Total distance.
- Current stop index.
- Total stops.
- ETA where available.

Keep the footer visible during map, queue and board interactions.

Use shadcn Progress.

Do not hide trip progress at the bottom of a long scrollable queue panel.

Ensure the footer does not cover map controls or workspace content.

## 26. Component selection standards

Use official shadcn/ui components appropriately.

Use:

- Button for actions.
- Toggle and ToggleGroup for selection states.
- Tabs for related views.
- Switch for boolean settings.
- Checkbox for independent selection.
- RadioGroup for mutually exclusive choices.
- Select for finite option lists.
- Command + Popover for searchable selection.
- DropdownMenu for contextual actions.
- Tooltip for icon-only actions.
- AlertDialog for destructive confirmation.
- Dialog only when a genuinely modal interaction is required.
- Collapsible or Accordion for advanced settings.
- Separator for flat section separation.
- Resizable for adjustable workspace panels.
- ScrollArea or native scrolling for independent panel content.
- Progress for trip progress.
- Skeleton for asynchronous loading.
- Sonner for transient feedback.
- Badge only for meaningful status or compact categorical information.

Do not use Button as a substitute for every type of selection control.

Do not use Card as a generic wrapper around every section.

Do not use Badge for ordinary labels, counts, dimensions and headings when normal typography is sufficient.

Retain custom components for specialized LED rendering, map rendering, audio playback and drag-and-drop behavior.

Do not introduce another UI component library.

## 27. Design system and theming

Preserve the existing theme architecture and all supported themes.

The UI must work correctly across existing light and dark themes.

Use semantic theme tokens:

- background
- foreground
- card
- card-foreground
- popover
- popover-foreground
- primary
- primary-foreground
- secondary
- secondary-foreground
- muted
- muted-foreground
- accent
- accent-foreground
- border
- input
- ring
- destructive

Do not introduce hardcoded purple, gray, white or black UI colors.

Hardware-specific LED colors and map-specific rendering colors may remain where they represent actual domain behavior.

Remove unnecessary page-level color overrides.

Reduce excessive primary-colored backgrounds.

Reserve primary emphasis for important actions and selected states.

Use neutral surfaces for ordinary panels.

Do not create new page-specific design systems.

Use existing CVA variants and shared component styles.

If shared variants require correction, ensure changes do not regress unrelated pages.

## 28. Typography standards

Establish a clear hierarchy:

- Workspace title: approximately 18–20px, semibold.
- Panel heading: approximately 14–16px, semibold.
- Section heading: approximately 13–14px, medium or semibold.
- Form labels and primary content: approximately 13–14px.
- Secondary metadata: approximately 12px.

Use the existing application typography system and Tailwind utilities.

Avoid excessively small text.

Avoid unnecessary uppercase headings.

Preserve uppercase LED content where required by existing data or rendering behavior.

Do not alter actual route names or announcement content merely to improve visual presentation.

Use monospace selectively for:

- Matrix dimensions.
- Technical values.
- Appropriate identifiers.
- Timing information where useful.

Do not use monospace for ordinary interface labels.

Use truncation only when necessary and provide access to full text.

## 29. Spacing and alignment

Use a consistent spacing scale based on existing design tokens and Tailwind spacing utilities.

Target:

- Toolbar height: 48–56px.
- Navigation height: 40–44px.
- Panel header height: 44–48px.
- Panel padding: 12–16px.
- Standard inputs: 34–36px.
- Standard buttons: 32–36px.
- Icon buttons: 30–32px.
- List rows: 36–44px.
- Field spacing: 8–12px.
- Section spacing: 16–24px.
- Standard icons: approximately 16px.

Use these as consistent design targets rather than arbitrary per-component overrides.

Align section titles and actions vertically.

Align input heights within the same form row.

Align labels consistently.

Keep list actions in predictable positions.

Use appropriate text wrapping.

Avoid arbitrary negative margins.

Avoid excessive padding around small controls.

Avoid empty regions caused by poorly distributed panel widths.

## 30. Buttons and interaction hierarchy

Apply a consistent button hierarchy.

Primary:

- Update Route.
- Create Route.
- Start Trip.
- Add Simulation within its contextual workspace.

Secondary:

- Simulate Route.
- Preview Boards.
- Copy To.
- Other important non-primary actions.

Ghost:

- Edit.
- Reorder.
- Expand.
- Fit.
- More options.
- Other contextual actions.

Destructive:

- Delete.
- Delete All.
- Other destructive operations.

Do not use destructive styling for harmless actions.

Use destructive confirmation dialogs where appropriate.

Do not render inactive controls as visually selected.

Ensure disabled controls are distinguishable from enabled controls.

Avoid permanently displaying every possible action on every list item.

Important actions must remain discoverable without excessive menu nesting.

## 31. Cards, borders and surfaces

Use a maximum of three meaningful visual surface levels:

1. Application workspace background.
2. Panel surface.
3. Selected or floating content where required.

Do not create nested Card components merely to group labels and fields.

Use semantic sections, spacing and Separator instead.

Remove unnecessary:

- Shadows.
- Rounded containers.
- Colored header strips.
- Repeated borders.
- Decorative icon backgrounds.
- Card backgrounds around simple fields.

Use the existing theme radius consistently.

Use borders only to communicate actual separation.

Use shadows primarily for floating elements such as dialogs, popovers and dropdowns.

## 32. Dialogs and overlays

Audit all dialogs and overlays used by the editor and simulator.

Replace unnecessary modal editing flows with inline editing or contextual inspector editing when it preserves the existing workflow.

Retain dialogs for interactions that genuinely require modal focus, including applicable confirmations and complex isolated tasks.

Investigate the dimmed-screen condition visible in supplied screenshots.

Verify:

- Dialog open and close state.
- Overlay lifecycle.
- Portal placement.
- Stacking contexts.
- z-index consistency.
- Focus trapping.
- Focus restoration.
- Escape behavior.
- Scroll locking.
- Cleanup on navigation and unmount.

Ensure no orphaned overlay remains after a dialog closes.

Do not remove legitimate modal dimming.

## 33. State and feedback

Provide consistent visual states for:

- Loading.
- Saving.
- Saved.
- Unsaved changes.
- Save failure.
- Invalid configuration.
- Empty simulation list.
- Empty queue.
- Missing audio.
- Unmapped stops.
- Rendering errors.
- Disabled actions.
- Active playback.
- Paused playback.

Use existing application state as the source of truth.

Do not introduce duplicate local state for values already managed by the editor.

Do not display a successful save before persistence succeeds.

Preserve existing unsaved-change protection.

Use inline validation near the relevant field.

Use toast feedback for completed operations where appropriate.

Avoid unnecessary toast messages for every property adjustment.

## 34. Accessibility and keyboard interaction

Ensure:

- Visible keyboard focus.
- Accessible names for icon-only controls.
- Correct labels for form fields.
- Appropriate aria-selected and aria-pressed states.
- Keyboard-operable tabs and menus.
- Keyboard-operable searchable selectors.
- Accessible alternatives to drag-and-drop.
- Correct disabled states.
- Sufficient text contrast.
- Sufficient selected-state contrast.
- Logical tab order.
- Appropriate dialog focus behavior.
- Usable interaction targets.

Do not rely on color alone to communicate selected, error, ready or playback states.

Preserve existing keyboard shortcuts.

Do not introduce global shortcuts that interfere with text input.

## 35. Performance requirements

The UI refactor must not degrade editor or simulator performance.

Investigate and prevent:

- Unnecessary re-renders of LED previews.
- Re-rendering every board during unrelated property changes.
- Remounting the map when switching unrelated tabs.
- Duplicate bitmap requests.
- Duplicate audio playback instances.
- Excessive state subscriptions.
- Expensive derived values recalculated on every render.
- Multiple animation loops for the same preview.
- Unnecessary timer recreation.
- Memory leaks from event listeners.
- Uncleaned animation frames.
- Stale asynchronous responses.
- Large hidden component trees performing unnecessary work.

Use existing state architecture.

Apply memoization and selective subscriptions where profiling or implementation evidence supports them.

Do not introduce unnecessary abstractions or speculative optimization.

Ensure preview updates remain immediate and smooth.

Avoid mounting a full active LED renderer for every simulation thumbnail.

Preserve the existing simulation timing model.

## 36. Recommended reusable UI components

Create or refactor reusable components where appropriate.

Suggested responsibilities:

- RouteEditorWorkspace
- RouteEditorToolbar
- BoardNavigation
- WorkspacePanel
- WorkspacePanelHeader
- RouteConfigurationPanel
- JourneyStopList
- RouteLanguageSelector
- RouteMapWorkspace
- BoardEditorWorkspace
- SimulationNavigator
- SimulationListItem
- LedPreviewWorkspace
- LedPreviewToolbar
- SimulationZoneList
- BoardPropertiesInspector
- ContentProperties
- TypographyProperties
- ScrollMotionProperties
- AdvancedRenderingProperties
- InBusContentNavigation
- StopAnnouncementNavigator
- StopAnnouncementDetails
- PasAudioControl
- AnnouncementTriggerSettings
- SimulatorWorkspace
- SimulatorToolbar
- TripStatusSummary
- LedBoardMonitor
- LedBoardMonitorGrid
- PlaybackQueuePanel
- AnnouncementLogPanel
- ReadinessIndicator
- TripProgressFooter

These names are recommendations, not mandatory replacements for existing suitable components.

Inspect existing components before creating new ones.

Do not duplicate equivalent functionality.

Do not create excessive micro-components without meaningful responsibility.

Separate presentation composition from domain logic.

Maintain strong TypeScript typing.

## 37. Implementation sequence

Implement in the following order:

Phase 1 — Repository inspection and baseline:

- Inventory existing functionality.
- Identify shared components and domain dependencies.
- Capture existing UI and behavior baseline.
- Identify current layout and scrolling problems.

Phase 2 — Shared workspace foundation:

- Global toolbar.
- Persistent board navigation.
- Panel architecture.
- Shared typography and spacing.
- Shared component variants.

Phase 3 — Route Information:

- Two-panel workspace.
- Unified journey stop list.
- Compact route identity.
- Searchable language selector.
- Improved map workspace.

Phase 4 — External board editors:

- Shared three-panel editor.
- Simulation navigator.
- LED preview workspace.
- Selected simulation content.
- Contextual properties inspector.

Phase 5 — In-bus editor:

- Shared content navigation.
- Stop announcement master-detail view.
- Audio controls.
- Slogans.
- Special messages.
- Trigger configuration.

Phase 6 — Simulator:

- Simulator toolbar.
- Trip status summary.
- Map workspace.
- LED monitoring grid.
- Playback workspace.
- Readiness indicator.
- Persistent trip progress.

Phase 7 — Cross-view consistency:

- Buttons.
- Forms.
- Typography.
- Spacing.
- Selection states.
- Cards.
- Borders.
- Dialogs.
- Tooltips.
- Loading and empty states.

Phase 8 — Validation and regression testing:

- Functional verification.
- Visual verification.
- Theme verification.
- Performance verification.
- Accessibility verification.
- Cleanup of obsolete UI code.

Complete all phases. Do not stop after the first page or first successful layout change.

## 38. Desktop viewport verification

Verify the complete editor and simulator at:

- 1280 × 720.
- 1366 × 768.
- 1440 × 900.
- 1536 × 864.
- 1920 × 1080.
- 2560 × 1440.

Verify actual browser viewport dimensions, not only physical monitor resolution.

At every target viewport:

- Toolbar remains usable.
- Navigation remains visible.
- Panels fit the available workspace.
- No unintended document-level horizontal scrolling.
- No clipped essential controls.
- No overlapping panels.
- No excessive empty space.
- Panel content scrolls independently.
- Essential actions remain accessible.
- LED previews retain their aspect ratios.
- Map remains usable.
- Long route names and translated content remain readable.
- Properties inspector remains usable.
- Simulator controls remain accessible.

Use desktop layout adaptations, resizable panels and appropriate overflow handling.

Mobile and tablet layouts are not required.

## 39. Functional regression checklist

Verify every existing operation, including:

- Route creation and update.
- Route validation.
- Split route configuration.
- Route number and separator.
- Source and destination selection.
- Custom stop selection.
- Add, edit, remove and reorder waypoints.
- Reverse route.
- Route path editing.
- Map fitting.
- Navigation preview.
- Language selection.
- Board switching.
- Simulation creation.
- Simulation selection.
- Simulation duplication.
- Simulation reordering.
- Simulation deletion.
- Delete All.
- Copy To.
- Single, two and three-line formats.
- Text editing.
- Translation.
- Icon selection.
- Typography settings.
- Text alignment.
- Scroll direction.
- Scroll speed.
- Advanced rendering settings.
- LED preview playback.
- Zoom and fit.
- Stop selection.
- Announcement stage selection.
- Language-specific announcements.
- PAS audio playback.
- Slogans.
- Special messages.
- Announcement chaining.
- JSON operations.
- Fullscreen.
- Unsaved-change handling.
- Simulator start and existing playback operations.
- Bus speed and playback speed.
- Map movement.
- Board playback.
- Queue ordering.
- Announcement logs.
- Readiness validation.
- Trip progress.

Use the repository's actual feature inventory to extend this checklist.

Do not assume a feature is working merely because its UI renders.

## 40. Acceptance criteria

The implementation is complete only when:

- Route Editor feels like a unified professional desktop studio.
- Route Simulator feels like an operational monitoring workstation.
- Navigation remains consistent across all editor views.
- Route Information uses an efficient two-panel architecture.
- Board editors use a consistent navigator, preview and inspector architecture.
- In-bus content follows predictable master-detail workflows.
- Excessive cards and nested containers are removed.
- Component selection matches interaction requirements.
- Primary and secondary actions have clear hierarchy.
- Selected items are immediately recognizable.
- Typography is readable and consistent.
- Spacing, padding and alignment are uniform.
- Panels use available viewport space efficiently.
- Essential controls remain accessible during scrolling.
- LED preview proportions remain correct.
- Map readability is improved.
- Audio and queue states are understandable.
- Trip progress is persistently visible.
- Existing theme support is preserved.
- No unrelated pages are modified.
- No existing functionality is lost.
- No business logic regressions are introduced.
- No new TypeScript errors are introduced.
- Existing build, lint and test commands pass, or pre-existing failures are documented separately.
- Obsolete UI components and unused styles introduced by the previous implementation are removed when safe.

## 41. Final deliverables

After implementation, provide:

1. Summary of completed changes.
2. Before-and-after layout architecture.
3. List of modified files.
4. List of new reusable components.
5. List of removed obsolete components.
6. Functional regression verification results.
7. Desktop viewport verification results.
8. Theme compatibility results.
9. Build, lint and test results.
10. Remaining issues or limitations, if any.

Do not claim that tests or visual verification were completed unless they were actually executed.

Do not leave placeholder implementations, unfinished UI sections, fake data or non-functional controls.

Do not deliver only recommendations.

Implement the complete refactor in the existing application while preserving all functional behavior.