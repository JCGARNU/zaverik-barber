-- Fotos nuevas de la barbería demo (barberos con barba y tatuajes). Solo cambia filas que aún
-- usan las fotos de stock anteriores; no toca fotos subidas por los negocios.
UPDATE businesses SET cover_url = 'https://images.unsplash.com/photo-1599351431202-1e0f0137899a?fm=jpg&q=70&w=1600&h=1100&fit=crop&crop=entropy'
 WHERE cover_url LIKE 'https://images.unsplash.com/photo-1585747860715-2ba37e788b70%';
UPDATE barbers SET photo_url = 'https://images.unsplash.com/photo-1582893561942-d61adcb2e534?fm=jpg&q=70&w=720&h=960&fit=crop&crop=faces'
 WHERE photo_url LIKE 'https://images.unsplash.com/photo-1553521041-d168abd31de3%';
UPDATE barbers SET photo_url = 'https://images.unsplash.com/photo-1656337789708-cdf37b07112d?fm=jpg&q=70&w=720&h=960&fit=crop&crop=faces'
 WHERE photo_url LIKE 'https://images.unsplash.com/photo-1598524374912-6b0b0bab43dd%';
