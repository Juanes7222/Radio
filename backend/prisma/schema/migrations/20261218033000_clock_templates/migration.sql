-- Only update stock phrases. Keep operator edits, voices and activation flags.
UPDATE "announcement_templates"
SET "text_template" = '{{greeting}}. {{time_sentence}}. Estás escuchando {{station_name}}.',
    "updated_at" = CURRENT_TIMESTAMP
WHERE "type" = 'hourly'
  AND "text_template" = 'Estás escuchando {{station_name}}, la hora en este momento es {{time_text}}.';

UPDATE "announcement_templates"
SET "text_template" = 'Sigue en sintonía con {{station_name}}. En este momento, {{time_text}}.',
    "updated_at" = CURRENT_TIMESTAMP
WHERE "type" = 'hourly'
  AND "text_template" = 'Sigue en sintonía con {{station_name}}. En este momento, son las {{time_text}}.';

UPDATE "announcement_templates"
SET "text_template" = '{{time_sentence}}. Te acompañamos en {{station_name}}.',
    "updated_at" = CURRENT_TIMESTAMP
WHERE "type" = 'hourly'
  AND "text_template" = 'Te acompañamos en {{station_name}}... Son las {{time_text}}.';
