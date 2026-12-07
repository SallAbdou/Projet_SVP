-- Schéma v1, point 1 : les 12 thématiques de Jeu.THEMATIQUES (jeu.js), slug = id, name = libelle.
insert into public.theme (slug, name) values
  ('llms', 'LLMs'),
  ('video', 'Vidéo'),
  ('image', 'Image'),
  ('automatisation', 'Automatisation et agents'),
  ('cybersecurite', 'Cybersécurité'),
  ('grandes-firmes', 'Actualité des grandes firmes'),
  ('monetisation', 'Monétisation'),
  ('finance', 'Finance et spéculation'),
  ('hardware', 'Hardware'),
  ('ia-entreprise', 'IA en entreprise'),
  ('ecosystemes', 'Ecosystèmes'),
  ('rd', 'Ingénierie R&D');
