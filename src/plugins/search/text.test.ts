import { describe, expect, it } from 'vitest';
import { EVERY_OCCURRENCE, occurrencesInHtml, occurrencesInText, readsBackAsTheSameMarkup, replacedInHtml, replacedInText } from './text';

describe('occurrencesInText', () => {
  it('左から重ならずに数え、大文字と小文字を区別する', () => {
    expect(occurrencesInText('aaaa', 'aa')).toEqual([0, 2]);
    expect(occurrencesInText('Cat cat CAT', 'cat')).toEqual([4]);
    expect(occurrencesInText('abc', '')).toEqual([]);
  });
});

describe('occurrencesInHtml', () => {
  it('文字の部分だけを、文字のまとまり（テキストノード）ごとの位置で返す', () => {
    expect(occurrencesInHtml('div', 'cat cat <b class="cat">cat</b>', 'cat')).toEqual([
      { node: 0, offset: 0 },
      { node: 0, offset: 4 },
      { node: 1, offset: 0 },
    ]);
  });

  it('タグ名・属性・style・style 要素と script 要素の中身には当たらない', () => {
    const html = '<cat-tag data-cat="cat" style="font-family:cat" title="cat"></cat-tag><style>.cat{}</style><script>cat</script>';
    expect(occurrencesInHtml('div', html, 'cat')).toEqual([]);
  });

  it('文字参照は読んだ後の文字で探す（&amp; の amp や &lt; の lt には当たらない）', () => {
    const html = 'a &amp; b &lt;c&gt;';
    expect(occurrencesInHtml('div', html, '&')).toEqual([{ node: 0, offset: 2 }]);
    expect(occurrencesInHtml('div', html, '<c>')).toEqual([{ node: 0, offset: 6 }]);
    expect(occurrencesInHtml('div', html, 'amp')).toEqual([]);
    expect(occurrencesInHtml('div', html, 'lt')).toEqual([]);
  });

  it('タグをまたぐ文字には当たらない（文字のまとまりごとに探す）', () => {
    expect(occurrencesInHtml('div', 'ca<b>t</b>', 'cat')).toEqual([]);
  });

  it('知らないタグ名の要素でも div として読む', () => {
    expect(occurrencesInHtml('not a tag', 'cat', 'cat')).toEqual([{ node: 0, offset: 0 }]);
  });
});

describe('replacedInHtml', () => {
  it('タグ名・属性・style に同じ文字があっても書き換えず、文字だけを置き換える', () => {
    const html = '<b class="cat" style="color:red; font-family:cat" data-cat="cat">cat</b> and cat';
    expect(replacedInHtml('div', html, 'cat', 'dog', EVERY_OCCURRENCE)).toEqual({
      html: '<b class="cat" style="color:red; font-family:cat" data-cat="cat">dog</b> and dog',
      count: 2,
    });
  });

  it('& < > を含む文字を探して置き換えられ、置き換えた後の文字は文字参照で書く', () => {
    const html = 'a &amp; b &lt;c&gt;';
    expect(replacedInHtml('div', html, '&', 'and', EVERY_OCCURRENCE).html).toBe('a and b &lt;c&gt;');
    expect(replacedInHtml('div', html, '<c>', '<d> & e', EVERY_OCCURRENCE).html).toBe('a &amp; b &lt;d&gt; &amp; e');
  });

  it('置き換える文字にタグを書いても要素にはならない', () => {
    const { html } = replacedInHtml('div', 'cat', 'cat', '<img src=x onerror="alert(1)">', EVERY_OCCURRENCE);
    expect(html).toBe('&lt;img src=x onerror="alert(1)"&gt;');
  });

  it('置き換える文字の $& や $1 は、そのままの文字として入れる', () => {
    expect(replacedInHtml('div', 'cat', 'cat', '$&$1$$', EVERY_OCCURRENCE).html).toBe('$&amp;$1$$');
  });

  it('style 要素と script 要素の中身は置き換えない', () => {
    expect(replacedInHtml('div', '<style>.cat{}</style>cat', 'cat', 'dog', EVERY_OCCURRENCE).html).toBe(
      '<style>.cat{}</style>dog',
    );
  });

  it('svg の中は svg として読み、path を壊さずに text の文字だけを置き換える', () => {
    const html = '<path d="M0 0 H10" data-x="cat"/><text x="1">cat</text>';
    expect(replacedInHtml('svg', html, 'cat', 'dog', EVERY_OCCURRENCE).html).toBe(
      '<path d="M0 0 H10" data-x="cat"></path><text x="1">dog</text>',
    );
  });

  it('table の中は table として読み、行と升目を壊さない', () => {
    const html = '<tbody><tr><td>cat</td><td style="color:red">cat</td></tr></tbody>';
    expect(replacedInHtml('table', html, 'cat', 'dog', EVERY_OCCURRENCE).html).toBe(
      '<tbody><tr><td>dog</td><td style="color:red">dog</td></tr></tbody>',
    );
  });

  it('指定した1か所だけを置き換えられる', () => {
    const html = 'cat cat <b>cat</b>';
    expect(replacedInHtml('div', html, 'cat', 'dog', { node: 0, offset: 4 })).toEqual({ html: 'cat dog <b>cat</b>', count: 1 });
    expect(replacedInHtml('div', html, 'cat', 'dog', { node: 1, offset: 0 })).toEqual({ html: 'cat cat <b>dog</b>', count: 1 });
  });

  it('指定した位置にその文字が無ければ、何も変えない', () => {
    const html = 'cat cat';
    expect(replacedInHtml('div', html, 'cat', 'dog', { node: 0, offset: 1 })).toEqual({ html, count: 0 });
    expect(replacedInHtml('div', html, 'cat', 'dog', { node: 3, offset: 0 })).toEqual({ html, count: 0 });
  });

  it('当たらなければ、書き方の違う html（<br/> など）も元の文字列のまま返す', () => {
    const html = 'a<br/>b';
    expect(replacedInHtml('div', html, 'zz', 'y', EVERY_OCCURRENCE)).toEqual({ html, count: 0 });
  });
});

describe('replacedInText', () => {
  it('すべての一致か、指定した位置の1か所を置き換える', () => {
    expect(replacedInText('cat & cat', 'cat', '<$&>', EVERY_OCCURRENCE)).toEqual({ text: '<$&> & <$&>', count: 2 });
    expect(replacedInText('cat & cat', 'cat', 'dog', 6)).toEqual({ text: 'cat & dog', count: 1 });
    expect(replacedInText('cat & cat', 'cat', 'dog', 5)).toEqual({ text: 'cat & cat', count: 0 });
  });
});

const RAW_TEXT_ELEMENTS_WHOSE_TEXT_IS_WRITTEN_WITHOUT_ESCAPING = ['xmp', 'iframe', 'noembed', 'noframes'];

describe('文字として見えない・そのまま書き出される要素（audit-1 #1）', () => {
  for (const inner of RAW_TEXT_ELEMENTS_WHOSE_TEXT_IS_WRITTEN_WITHOUT_ESCAPING) {
    it(`${inner} の中の文字には当たらず、置き換える文字のタグが要素にならない`, () => {
      const html = `<${inner}>cat</${inner}><b>cat</b>`;
      expect(occurrencesInHtml('div', html, 'cat')).toHaveLength(1);
      const { html: replaced } = replacedInHtml('div', html, 'cat', `</${inner}><i>x</i>`, EVERY_OCCURRENCE);
      const reparsed = document.createElement('div');
      reparsed.innerHTML = replaced;
      expect(reparsed.querySelector('i')).toBeNull();
    });
  }

  for (const tag of ['style', 'script', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript', 'plaintext']) {
    it(`要素そのものが ${tag} なら、その中身には当たらず書き換えない`, () => {
      const html = '.cat { color: red }';
      expect(occurrencesInHtml(tag, html, 'cat')).toEqual([]);
      expect(replacedInHtml(tag, html, 'cat', 'dog', EVERY_OCCURRENCE).html).toBe(html);
    });
  }
});

describe('readsBackAsTheSameMarkup（置き換えた後の html を読み直して確かめる。audit-1 #1 の再発防止）', () => {
  it('ふつうの html と、エスケープした文字は同じ形で読み直せる', () => {
    expect(readsBackAsTheSameMarkup('div', 'a &lt;i&gt;x&lt;/i&gt; <b class="c">&amp;</b>')).toBe(true);
    expect(readsBackAsTheSameMarkup('svg', '<path d="M0 0"></path><text>&lt;x&gt;</text>')).toBe(true);
  });

  it('そのまま書き出された文字が要素になる html は、読み直すと形が変わるので見分けられる', () => {
    expect(readsBackAsTheSameMarkup('div', '<xmp></xmp><i>x</i></xmp>')).toBe(false);
    expect(readsBackAsTheSameMarkup('div', '<noembed></noembed><i>x</i></noembed>')).toBe(false);
  });
});
