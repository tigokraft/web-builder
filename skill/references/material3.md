# Material Design 3 (M3) Overlay

Platform overlay for Android UI kits. [Material 3]

## Touch, Grid, and Shape
- Maintain minimum 48 × 48 dp touch targets for all interactive controls. [Material 3]
- Align elements to a 4dp baseline grid and an 8dp layout grid. [Material 3]
- Apply the shape scale: None (0dp), Extra-small (4dp), Small (8dp), Medium (12dp), Large (16dp), Extra-large (28dp), Full (pill/circle). [Material 3]

## Typography and Color
- Use standard type scale roles across Large, Medium, and Small sizes: Display, Headline, Title, Body, and Label. [Material 3]
- Configure key defaults: Body Large (16sp), Body Medium (14sp), and Label Large (14sp). [Material 3]
- Apply standard color roles: `primary`, `onPrimary`, `primaryContainer`, `onPrimaryContainer`, `secondary`, `tertiary`, `error`, `surface`, `onSurface`, `surfaceVariant`, `outline`, `outlineVariant`. [Material 3]
- Apply surface container roles across elevation levels from lowest to highest. [Material 3]
- Generate tonal palettes in the HCT (Hue, Chroma, Tone) color space. [Material 3]
- Dynamic color from user wallpaper is optional; always ship a fallback baseline scheme. [Material 3]

## Elevation and States
- Express elevation via tonal surface colors rather than heavy drop shadows. [Material 3]
- Apply state layer opacities over containers: Hover (8%), Focus (10%), Pressed (10%), Dragged (16%). [Material 3]

## Components
- Use a Top App Bar for screen context, navigation, and contextual actions. [Material 3]
- Use a Navigation Bar with 3 to 5 destinations on compact screens. [Material 3]
- Use a Navigation Rail on medium screen widths (600–839dp). [Material 3]
- Use a Navigation Drawer on expanded screen widths (840dp and above). [Material 3]
- Reserve the Floating Action Button (FAB) for the single primary, constructive screen action. [Material 3]
- Use Bottom Sheets for focused contextual workflows and supplementary tasks. [Material 3]
- Use Snackbars for brief, non-blocking feedback with an optional single action. [Material 3]

## Responsive Layout and System Integration
- Design for standard window size classes: Compact (<600dp), Medium (600–839dp), Expanded (≥840dp). [Material 3]
- Implement edge-to-edge layout and handle system window insets explicitly. [Material 3]
- Support predictive back gestures with smooth transitions. [Material 3]

## Implementation
- In Jetpack Compose, wrap layouts in `MaterialTheme` using `colorScheme`, `typography`, and `shapes` from tokens. [Material 3]
