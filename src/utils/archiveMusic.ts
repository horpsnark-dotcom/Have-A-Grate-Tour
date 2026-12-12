const ARCHIVE_API = 'https://archive.org';
const FIRST_YEAR = 1965;
const LAST_YEAR = 1995;
const RESULTS_PER_PAGE = 50;

interface ArchiveSearchDocument {
  identifier?: string;
  title?: string;
  date?: string;
}

interface ArchiveSearchResponse {
  response?: {
    numFound?: number;
    docs?: ArchiveSearchDocument[];
  };
}

interface ArchiveFile {
  name?: string;
  format?: string;
  title?: string;
  track?: string;
  private?: string | boolean;
}

interface ArchiveMetadataResponse {
  metadata?: {
    title?: string;
    date?: string;
  };
  files?: ArchiveFile[];
}

export interface ArchiveTrack {
  identifier: string;
  title: string;
  showTitle: string;
  showDate: string;
  url: string;
}

export interface ArchiveShow {
  identifier: string;
  title: string;
  date: string;
  tracks: ArchiveTrack[];
}

function randomIndex(length: number): number {
  return Math.floor(Math.random() * length);
}

function shuffled<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function archiveFileUrl(identifier: string, name: string): string {
  const encodedName = name.split('/').map(encodeURIComponent).join('/');
  return `${ARCHIVE_API}/download/${encodeURIComponent(identifier)}/${encodedName}`;
}

async function getSearchResults(year: number, page: number, signal?: AbortSignal) {
  const url = new URL(`${ARCHIVE_API}/advancedsearch.php`);
  url.searchParams.set('q', `collection:GratefulDead AND mediatype:etree AND year:${year}`);
  url.searchParams.append('fl[]', 'identifier');
  url.searchParams.append('fl[]', 'title');
  url.searchParams.append('fl[]', 'date');
  url.searchParams.set('rows', String(RESULTS_PER_PAGE));
  url.searchParams.set('page', String(page));
  url.searchParams.set('output', 'json');

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Archive.org show search failed (${response.status}).`);
  }
  return (await response.json()) as ArchiveSearchResponse;
}

export async function fetchRandomArchiveShow(signal?: AbortSignal): Promise<ArchiveShow> {
  const year = FIRST_YEAR + randomIndex(LAST_YEAR - FIRST_YEAR + 1);
  const firstPage = await getSearchResults(year, 1, signal);
  const firstResponse = firstPage.response;
  const firstDocs = firstResponse?.docs ?? [];
  const resultCount = firstResponse?.numFound ?? 0;

  if (resultCount === 0 || firstDocs.length === 0) {
    throw new Error(`No streamable Grateful Dead shows were found for ${year}.`);
  }

  const pageCount = Math.ceil(resultCount / RESULTS_PER_PAGE);
  const randomPage = 1 + randomIndex(pageCount);
  const pageDocs =
    randomPage === 1
      ? firstDocs
      : ((await getSearchResults(year, randomPage, signal)).response?.docs ?? []);
  const candidates = shuffled(pageDocs.length > 0 ? pageDocs : firstDocs).filter(
    (document): document is ArchiveSearchDocument & { identifier: string } =>
      typeof document.identifier === 'string',
  );
  let lastProblem = 'No playable MP3 tracks were found in the selected shows.';

  for (const candidate of candidates.slice(0, 5)) {
    const response = await fetch(
      `${ARCHIVE_API}/metadata/${encodeURIComponent(candidate.identifier)}`,
      { signal },
    );
    if (!response.ok) {
      lastProblem = `Archive.org could not load show details (${response.status}).`;
      continue;
    }

    const item = (await response.json()) as ArchiveMetadataResponse;
    const files = (item.files ?? [])
      .filter(
        (file): file is ArchiveFile & { name: string } =>
          typeof file.name === 'string' &&
          /\.mp3$/i.test(file.name) &&
          /mp3/i.test(file.format ?? '') &&
          file.private !== true &&
          file.private !== 'true',
      )
      .sort((a, b) => Number(a.track || 0) - Number(b.track || 0));

    if (files.length === 0) continue;

    const showTitle =
      item.metadata?.title || candidate.title || candidate.identifier;
    const showDate = item.metadata?.date || candidate.date || String(year);
    const tracks = files.map((file) => ({
      identifier: candidate.identifier,
      title: file.title || file.name.replace(/\.mp3$/i, ''),
      showTitle,
      showDate,
      url: archiveFileUrl(candidate.identifier, file.name),
    }));

    return {
      identifier: candidate.identifier,
      title: showTitle,
      date: showDate,
      tracks,
    };
  }

  throw new Error(lastProblem);
}
