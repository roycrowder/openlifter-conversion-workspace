# OpenLifter CSV Converter

This is a local-only web app for converting OpenLifter OPL Format v1 CSV files into the upload-ready CSV shape shown by the provided `CORRECT.txt` and meet data example.

## How to use it

1. Open `index.html` in a web browser.
2. Choose one OpenLifter `.opl.csv` file or one previously saved converter CSV.
3. Review the lifter data and meet data tables.
4. Hover over amber-highlighted fields to see why they may need review.
5. Click any cell to fix it before saving.
6. Use a row's `Remove` button to mark duplicate or unwanted records. Use `Restore` if that was a mistake.
7. Use the two save buttons to download:
   - the converted lifter data CSV
   - the converted meet data CSV

The app does not upload anything to GitLab. It only prepares the files.

Previously saved lifter data and meet data CSVs can be loaded again later for more edits.

## Current conversion behavior

- Reads the OpenLifter meet metadata section and lifter results section.
- Converts the meet metadata into the meet data CSV format.
- Removes the OpenLifter `Points` column from lifter data.
- Adds blank `Bench4Lbs` and `Deadlift4Lbs` columns when an OpenLifter file does not include them.
- Removes OpenLifter's leading apostrophe from dates.
- Rounds bodyweights and totals to whole pounds.
- Recalculates age when both birth date and meet date are present.
- Calculates weight class from rounded bodyweight.
- Converts bench-only and bench/deadlift rows from `Sleeves` or `Wraps` to `Bare`.
- Denotes negative values in `Lbs` fields as failed lifts.
- Keeps lift attempt numbers as entered in OpenLifter because the sample's manual pound corrections are not fully derivable from the source files.
