ALTER TABLE circlepot.profiles
  ADD COLUMN display_name text CHECK (char_length(display_name) <= 80),
  ADD COLUMN contact_email text CHECK (char_length(contact_email) <= 254);
