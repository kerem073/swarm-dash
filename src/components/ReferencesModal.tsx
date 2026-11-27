import { REFERENCES } from '../data/references';

/** Full bibliography modal — shared by the tour and the intro overlay. */
export default function ReferencesModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="tour-refs-modal" onClick={onClose}>
      <div className="tour-refs-box" onClick={(e) => e.stopPropagation()}>
        <h3>References</h3>
        <ol>
          {REFERENCES.map((r) => (
            <li key={r.id}>
              {r.authors} ({r.year}). <i>{r.title}</i>. {r.venue}.
              {r.doi && (
                <>
                  {' '}
                  <a href={`https://doi.org/${r.doi}`} target="_blank" rel="noreferrer">
                    doi:{r.doi}
                  </a>
                </>
              )}
              {!r.doi && r.url && (
                <>
                  {' '}
                  <a href={r.url} target="_blank" rel="noreferrer">
                    {r.url}
                  </a>
                </>
              )}
            </li>
          ))}
        </ol>
        <button className="vbtn primary" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
