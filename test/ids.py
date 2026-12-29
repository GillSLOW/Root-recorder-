# Every fixed name in the page must be used once: a form field sharing a name with a button breaks one of them
import re
page=re.findall(r'id="(\w+)"',open('app/assets/index.html').read());forms=set(re.findall(r'id="(\w+)"',open('app/assets/app.js').read()))
bad=[i for i in set(page) if page.count(i)>1]+sorted(set(page)&forms)
print('FAIL names used twice: '+str(bad) if bad else 'PASS no name is used twice')
