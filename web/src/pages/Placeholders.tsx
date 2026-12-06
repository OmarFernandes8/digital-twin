import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <div className="grid min-h-[50vh] place-items-center text-center">
      <div>
        <div className="font-mono text-4xl text-accent">404</div>
        <p className="mt-2 text-slate-400">This page does not exist.</p>
        <Link to="/" className="btn-primary mt-4">Back to the site</Link>
      </div>
    </div>
  );
}
