import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // tem outro package-lock na pasta de cima (C:\projetos): a raiz do projeto é esta
  turbopack: { root: path.join(__dirname) },
  // sem o selo do modo dev por cima dos prints e do vídeo
  devIndicators: false,
};

export default nextConfig;
