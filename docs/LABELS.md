# Inventory labels and lookup

## Print

Stores can open **Print asset label** from an asset record, or open **Scan inventory labels** and enter labels in bulk. Enter the company name as it should appear on the label.

Enter a permanent asset tag, `I:` followed by a consumable item code, or `L:` followed by an active bin code, one per line. Use **A4 sheets** for up to 98 labels at 14 per sheet or **Individual label** for a single 88 × 42 mm label. Download the PDF and print at **Actual size**. Use plain paper to check alignment before using label stock. Submit the same codes to reprint.

The application makes Code 128 barcodes locally and prints the readable inventory code alongside them. Asset barcodes use a compact stable identifier so long tags can still fit. No license labels are available.

## Scan

Focus **Barcode or asset tag**, then scan with a USB keyboard-mode scanner configured to send Enter. For manual lookup, type the code and choose **Look up**. On a supported browser over trusted HTTPS, choose **Scan with camera** and allow camera access. The video is processed in the browser. If Code 128 camera support is unavailable, use the keyboard scanner or manual lookup.

Stores, IT Head and Executive can look up inventory labels. An employee can look up an asset on their own active handover. The code identifies a record and the application checks the signed-in account’s permissions.

Before piloting on site, verify the chosen printer at actual size, scan individual and A4 layouts at normal operating distances, and repeat on the office’s managed phone and USB scanner. Record device, media, expected and observed results, and retry rate.

## QR labels

Choose **QR code** as the label format when your printer or scanner uses two-dimensional codes. Both formats encode the same inventory identifier and go through the same access-checked lookup. Browser cameras can scan a format when the device reports support. Keep a keyboard scanner or manual entry available as a fallback. Include both formats in the physical print and scanner trial.
