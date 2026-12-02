// 파워링크 광고주 수집기(.github/scripts/powerlink-collect.mjs)의 읽기 규칙.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAds, adKey } from '../../.github/scripts/powerlink-collect.mjs';

const item = (url, site, tit, desc, period) => `<li data-index="1" class="lst type_subtitle">
  <a class="site" data-nlog-params='{"display_url":"${url}"}'>${site} </a>
  <span class="lnk_tit">${tit}</span>
  <a class="link_desc" href="#"><strong class='hl'>창업</strong> 비용 &amp; 지원</a>
  <div class="period_area"><span class="tit">광고집행기간</span> <em class="txt">${period}</em></div></li>`;

test('광고 목록에서 업체·주소·문구·기간·순위를 읽는다', () => {
  const html = '<ul>' + item('https://www.a.co.kr', '가게A', '제목A', '', '13~24개월')
    + item('https://map.naver.com/p/entry/place/1', '', '치과B', '', '0~3개월') + '</ul>';
  const ads = parseAds(html);
  assert.equal(ads.length, 2);
  assert.deepEqual(
    { rank: ads[0].rank, name: ads[0].name, domain: ads[0].domain, desc: ads[0].desc, period: ads[0].period },
    { rank: 1, name: '가게A', domain: 'a.co.kr', desc: '창업 비용 & 지원', period: '13~24개월' },
  );
  assert.equal(ads[1].name, '치과B', '업체명이 비면 광고 제목으로 채운다');
});

test('여러 업체가 나눠 쓰는 네이버 지도·블로그 주소는 경로까지 구분한다', () => {
  assert.equal(adKey('https://www.shop.com/event?x=1'), 'shop.com');
  assert.notEqual(adKey('https://map.naver.com/p/entry/place/1'), adKey('https://map.naver.com/p/entry/place/2'));
  assert.equal(adKey('https://blog.naver.com/abc/'), 'blog.naver.com/abc');
});
