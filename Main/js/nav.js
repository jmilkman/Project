// Mobile navigation: adds a menu button to the top nav on small screens.
// The menu is built from the page's own desktop links, so there is one list to maintain.
(function () {
  const nav = document.querySelector('nav');
  const desktopLinks = nav && nav.querySelector('[data-nav-links]');
  if (!desktopLinks) return;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'md:hidden shrink-0 ml-4 -my-1 w-10 h-10 flex items-center justify-center rounded-lg text-[#c3f5ff] hover:text-[#00daf3] transition-colors';
  button.setAttribute('aria-controls', 'mobile-menu');
  button.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true"></span>';
  const icon = button.firstElementChild;

  const menu = document.createElement('div');
  menu.id = 'mobile-menu';
  menu.className = 'md:hidden absolute top-full left-0 w-full bg-[#0b1326] border-b border-[#00daf3]/10 font-headline';
  desktopLinks.querySelectorAll('a').forEach((link) => {
    const item = document.createElement('a');
    item.href = link.getAttribute('href');
    item.textContent = link.textContent;
    const current = link.hasAttribute('aria-current');
    if (current) item.setAttribute('aria-current', link.getAttribute('aria-current'));
    item.className = 'block px-8 py-4 border-t border-[#00daf3]/10 ' +
      (current ? 'text-[#00daf3]' : 'text-slate-300 hover:text-[#c3f5ff]');
    menu.appendChild(item);
  });

  function setOpen(open) {
    menu.hidden = !open;
    icon.textContent = open ? 'close' : 'menu';
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  }

  button.addEventListener('click', () => setOpen(menu.hidden));
  document.addEventListener('click', (e) => {
    if (!menu.hidden && !nav.contains(e.target)) setOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) {
      setOpen(false);
      button.focus();
    }
  });

  setOpen(false);
  desktopLinks.after(button);
  nav.appendChild(menu);
})();
