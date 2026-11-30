import { createServer } from 'node:http';

function page(fixed, omitSave) {
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Demo preferences</title>
<style>
  body { margin: 4rem auto; max-width: 42rem; padding: 0 1rem; font: 18px system-ui; color: #161f30; background: #eff3f8; }
  main { padding: 2rem; background: white; border-radius: 12px; }
  h1 { margin-top: 0; }
  label, input, button { display: block; }
  input, button { font: inherit; margin: .5rem 0 1.25rem; padding: .65rem; }
  button { color: white; background: #193f84; border: 0; border-radius: 4px; }
</style>
<main>
  <h1>Profile preferences</h1>
  <form>
    <label for="display-name">Display name</label>
    <input id="display-name" name="name">
    ${omitSave ? '' : '<button>Save preferences</button>'}
  </form>
  <p role="status"></p>
</main>
<script>
  const form = document.querySelector('form');
  const name = document.querySelector('#display-name');
  name.value = localStorage.getItem('display-name') ?? '';
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (${fixed}) localStorage.setItem('display-name', name.value);
    document.querySelector('[role="status"]').textContent = 'Saved';
  });
</script>
</html>`;
}

export async function startFixture(variant) {
  const server = createServer((request, response) => {
    if (request.url === '/next') {
      if (variant === 'navigation-unavailable') {
        response.writeHead(503, { 'content-type': 'text/html' }).end('<h1>Unavailable</h1>');
      } else {
        response.writeHead(200, { 'content-type': 'text/html' }).end('<h1>Saved</h1>');
      }
      return;
    }
    if (request.url !== '/settings') {
      response.writeHead(404).end();
      return;
    }
    if (variant === 'unavailable') {
      response.writeHead(503, { 'content-type': 'text/plain' }).end('App unavailable');
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    const html = page(variant === 'fixed', variant === 'missing-button');
    response.end(html.replace('</main>', '<a href="/next">Next page</a></main>'));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}
