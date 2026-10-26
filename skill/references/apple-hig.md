# Apple Human Interface Guidelines (HIG) Overlay

Platform overlay for iOS, iPadOS, and macOS UI kits. [Apple HIG]

## Touch and Layout
- Maintain minimum 44 × 44 pt hit targets for touch controls. [Apple HIG]
- Respect safe areas across all screens, accommodating cutouts, rounded corners, and Dynamic Island. [Apple HIG]
- Use continuous rounded corners (squircles) for cards, sheets, and control backgrounds. [Apple HIG]
- Build concentric shapes for nested elements: share a common center and set inner corner radius equal to container radius minus padding. [Apple HIG]

## Typography and Color
- Use system fonts SF Pro and SF Pro Rounded. [Apple HIG]
- Apply Dynamic Type text styles at default size and support accessibility scaling: Large Title (34pt), Title 1 (28pt), Title 2 (22pt), Title 3 (20pt), Headline (17pt semibold), Body (17pt), Callout (16pt), Subheadline (15pt), Footnote (13pt), Caption 1 (12pt), Caption 2 (11pt). [Apple HIG]
- Use semantic colors (`label`, `secondaryLabel`, `systemBackground`, `secondarySystemBackground`) that adapt to light and dark modes automatically. [Apple HIG]
- Use materials and vibrancy for layered UI depth; ensure text remains legible and contrastive over translucent backgrounds. [Apple HIG]

## Iconography and Feedback
- Use SF Symbols matched to adjacent text weight and scale for optical alignment. [Apple HIG]
- Trigger haptics sparingly and only to confirm significant user actions or state changes. [Apple HIG]
- Respect accessibility settings: Reduce Motion and Increase Contrast. [Apple HIG]

## Navigation and Hierarchy
- Use a persistent bottom tab bar for top-level navigation, with 3 to 5 tabs on iPhone. [Apple HIG]
- Use a navigation bar with a large title for hierarchical navigation transitions. [Apple HIG]
- Present modal sheets for focused, self-contained tasks; always include an explicit dismiss control (Cancel or Done). [Apple HIG]

## macOS Conventions
- Provide menu bar commands for every action in the interface. [Apple HIG]
- Assign standard keyboard shortcuts to frequent actions and menu commands. [Apple HIG]
- Use smaller control sizes calibrated for mouse and trackpad precision. [Apple HIG]
- Include explicit hover states on interactive controls. [Apple HIG]
- Use sidebar navigation for multi-level hierarchical navigation. [Apple HIG]
- Support flexible window resizing. [Apple HIG]

## Implementation
- In SwiftUI, prefer native system components and built-in modifiers before building custom controls. [Apple HIG]
