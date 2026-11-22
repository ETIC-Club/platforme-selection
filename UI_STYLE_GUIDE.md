# ETIC interface styling

The visual direction is a restrained ETIC workspace: white surfaces, warm neutral surroundings, Montserrat typography, and recognizable teal-to-green actions matching the supplied reference.

The root `--font-primary` points to the loaded Montserrat font. Form controls inherit it. Headings use weight and size for hierarchy; avoid introducing page-specific font families.

Green action classes compose `primary` from `src/components/primaryAction.module.css`. The shared class owns the gradient, rounded corners, shadow, typography, focus-compatible states, and restrained hover/press motion. Local classes retain dimensions appropriate to their context; circular icon buttons remain circular. The event administration panel uses the same root action tokens for its button descendants. Red rejection and amber pending actions retain their semantic colors.

CSS Modules `composes` works on a single class selector; descendant and grouped selectors must not contain it. Mobile selection uses the existing dedicated layout with a full-width white candidate surface, no outer card border/radius, and fixed bottom controls. Content padding protects readability without creating an outer gutter. Scrollable content includes bottom clearance for the controls and respects safe-area insets.

Thought experiment: to change the green action gradient everywhere, change `--action-gradient` once. Do not copy another gradient into a modal stylesheet.

Dialogs use `Dialog` for shared keyboard/focus behavior. Decision controls use native selects so the browser handles keyboard and touch interaction. Table headers may wrap inside their columns; row actions stay visible, and floating row menus render in a portal so scroll containers cannot clip them. Use the darker text tokens for labels/statuses; keep the bright brand tokens for fills and decorative accents.

Keyboard thought experiment: press Tab on the final control of an open dialog. Focus returns to its first control, rather than moving behind the overlay. Escape dismisses the dialog and restores the trigger, except while saving. Native select elements handle arrow keys and mobile option pickers without a second custom interaction model.
