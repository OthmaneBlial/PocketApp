# Using the travel checklist

[Get the demo](../demo.html) · [Walkthrough](walkthrough.md) · [Build](../README.md#pack-the-example)

On GitHub, choose **Download raw file** on the [demo page](../demo.html), then open the saved HTML in a browser. The six tasks are fictional. The example uses French labels.

**Fichier local** means you are editing the copy in the current tab. **Exporter ma copie** saves a new HTML file. Check your downloads before you close or reload. The file you opened stays unchanged.

**Serveur Express** means the server saves edits to its local SQLite database. You can export a copy at any time. The server and that file then have independent histories.

## Add a whole packing list

For a single item, type in **Nouvelle tâche** and press Enter. Use the pencil to rename a task or the bin to remove it.

Paste the next three lines into the same field, or open **… → Ajouter plusieurs tâches**.

```text
- [x] Reserve the campsite
- [ ] Pack binoculars
Bring a raincoat
```

Click **Ajouter (3)**. You should now have nine tasks, three complete. The dialog accepts plain lines, bullets and Markdown checkboxes. Blank lines are ignored. You can review up to 100 tasks at a time. An invalid line stops the entire batch and leaves your single-task draft intact.

## Find and share part of the list

Choose **Toutes** for all tasks, **À faire** for open tasks or **Terminées** for completed ones. The magnifying glass searches the current selection. Under **Terminées**, type `meteo` to find **Vérifier la météo**. Escape clears and closes search.

- **… → Télécharger la sélection** saves the visible tasks as `pocketapp.txt`, a UTF-8 file with Markdown checkboxes. It omits identifiers, drafts and the database.
- **… → Imprimer la sélection** opens the print dialog with the visible tasks.
- **… → Télécharger la base SQLite** saves the entire database as `pocketapp.sqlite`.
- **Exporter ma copie** saves the whole app and database as `pocketapp.html`.

Filters leave the progress count unchanged. Pasting the text export back creates new tasks. Use **Comparer** to match existing tasks instead.

## Combine two copies

For an example with two different seventh tasks, try the [compass exercise](../README.md#bring-two-offline-copies-together). To make your own pair, follow these steps.

1. Open the same HTML file twice. In each tab, add a different task.
2. Export the second tab. Drag that download onto the first tab, or click **Comparer** and choose the file. On a narrow screen, look for the two arrows.
3. Review the proposed changes. Only new tasks start selected. You can keep your title while accepting a checkmark, skip a deletion or restore an item. **Annuler** cancels the review.
4. Choose **Appliquer**, then **Exporter ma copie**. Open the new download and look for both additions. Comparing the same copy again will not duplicate them.

<p align="center">
  <img src="compare.png" width="568" alt="Five proposed changes. The completion, deletion and new task are selected. The rename and restoration are skipped.">
</p>

The comparison also accepts standalone SQLite backups with a `.sqlite`, `.sqlite3` or `.db` extension. Use an exported snapshot. The browser file picker cannot check for pending changes in a live database’s journal or write-ahead log.

The open app reads the selected database locally. It checks compatibility and uses its own code to read the tasks. If a reviewed task changed in the meantime, start the comparison again.
